import { type Icon, ICONS, type IconName } from "./icons.ts";
import { type Box, clock, EDGE, HEIGHT, MIDDLE, type Page, TIMELINE, type Tile, titleOf, WIDTH } from "./menu.ts";
import type { SpriteSheet } from "./scenes.ts";
import type { Screening } from "./vr-kind.ts";

const FONT = "-apple-system, sans-serif";
const TILE = "rgb(28 34 40 / 92%)";
const TILE_LOOKED_AT = "rgb(56 104 168 / 96%)";
const DISABLED = "rgb(255 255 255 / 30%)";
const SELECTED = "#6db3ff";
const LEAVE = "rgb(240 243 246 / 96%)";
const LEAVE_LOOKED_AT = "white";
const DARK = "#141a20";

function roundedBox(context: CanvasRenderingContext2D, { x, y, width, height }: Box, radius: number): void {
  context.beginPath();
  context.moveTo(x + radius, y);
  context.arcTo(x + width, y, x + width, y + height, radius);
  context.arcTo(x + width, y + height, x, y + height, radius);
  context.arcTo(x, y + height, x, y, radius);
  context.arcTo(x, y, x + width, y, radius);
  context.closePath();
}

function text(
  context: CanvasRenderingContext2D,
  words: string,
  x: number,
  y: number,
  size: number,
  colour = "white",
): void {
  context.fillStyle = colour;
  context.font = `600 ${size}px ${FONT}`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(words, x, y);
}

function icon(
  context: CanvasRenderingContext2D,
  name: IconName,
  x: number,
  y: number,
  size: number,
  colour = "white",
): void {
  const { path, width, height, fills, lines }: Icon = ICONS[name];
  const scale = (size * fills) / height;
  context.save();
  context.translate(x - (width * scale) / 2, y - (size * fills) / 2);
  context.scale(scale, scale);
  if (lines) {
    context.strokeStyle = colour;
    context.lineWidth = 2;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.stroke(new Path2D(path));
  } else {
    context.fillStyle = colour;
    context.fill(new Path2D(path));
  }
  context.restore();
}

export type Timeline = {
  time: number;
  duration: number;
  lookedAt?: number;
  sprites?: SpriteSheet;
  screening?: Screening;
};

/** One eye's view of the frame at a time */
function preview(context: CanvasRenderingContext2D, { sprites, screening }: Timeline, time: number, x: number): void {
  const frame = sprites?.frames.findLast(({ from }) => from <= time);
  if (!sprites || !frame) return;
  const width = screening === "180 LR" ? frame.width / 2 : frame.width;
  const height = screening === "360 TB" ? frame.height / 2 : frame.height;
  const scale = Math.min(300 / width, 180 / height);
  const box = { x: x - (width * scale) / 2, y: EDGE + 8, width: width * scale, height: height * scale };
  context.save();
  roundedBox(context, box, 12);
  context.clip();
  context.drawImage(sprites.image, frame.x, frame.y, width, height, box.x, box.y, box.width, box.height);
  context.restore();
}

/** How much has played, with a line across it at a place of its own. Both from 0 to 1 */
function drawTimelineBar(context: CanvasRenderingContext2D, box: Box, played: number, marked: number): number {
  const { x, y, width, height } = box;
  context.fillStyle = "rgb(255 255 255 / 30%)";
  roundedBox(context, box, height / 2);
  context.fill();
  context.fillStyle = SELECTED;
  roundedBox(context, { x, y, width: Math.max(height, width * played), height }, height / 2);
  context.fill();
  const place = x + marked * width;
  context.fillStyle = "white";
  context.fillRect(place - 3, y - 12, 6, height + 24);
  return place;
}

function drawTimeline(context: CanvasRenderingContext2D, timeline: Timeline): void {
  const { time, duration, lookedAt } = timeline;
  const { x, y, width, height } = TIMELINE;
  context.fillStyle = TILE;
  roundedBox(context, { x: x - 30, y: y - 30, width: width + 60, height: height + 60 }, 24);
  context.fill();
  const played = duration ? Math.min(1, time / duration) : 0;
  const at = lookedAt === undefined ? time : lookedAt * duration;
  const place = drawTimelineBar(context, TIMELINE, played, lookedAt ?? played);
  preview(context, timeline, at, Math.max(160, Math.min(WIDTH - 160, place)));
  text(context, `${clock(at)} / ${clock(duration)}`, Math.max(190, Math.min(WIDTH - 190, place)), EDGE + 212, 38);
}

const BAR = { height: 14, margin: 22 };

/** Along the bottom of a tile */
function drawProgress(context: CanvasRenderingContext2D, tile: Tile, progress: number): void {
  const { height } = BAR;
  const margin = tile.leaves ? 12 : BAR.margin;
  const inset = tile.leaves ? 50 : margin;
  const width = tile.width - 2 * inset;
  const bar = { x: tile.x + inset, y: tile.y + tile.height - margin - height / 2, width, height };
  context.fillStyle = tile.leaves ? "rgb(20 26 32 / 20%)" : "rgb(255 255 255 / 30%)";
  roundedBox(context, bar, height / 2);
  context.fill();
  if (!progress) return;
  context.fillStyle = tile.leaves ? DARK : "white";
  roundedBox(context, { ...bar, width: Math.max(height, width * progress) }, height / 2);
  context.fill();
}

/** Light and rounded, where the rest are dark */
function drawLeaving(context: CanvasRenderingContext2D, tile: Tile, lookedAt: boolean, progress: number): void {
  context.fillStyle = lookedAt ? LEAVE_LOOKED_AT : LEAVE;
  roundedBox(context, tile, tile.height / 2);
  context.fill();
  const y = tile.y + tile.height / 2 - (lookedAt ? 8 : 0);
  if (typeof tile.icon === "string") icon(context, tile.icon, tile.x + 78, y, 56, DARK);
  text(context, tile.label, tile.x + tile.width / 2 + 28, y, 40, DARK);
  if (lookedAt) drawProgress(context, tile, progress);
}

/** Smaller if it has to be to fit, or on two lines if that would make it too small */
function label(context: CanvasRenderingContext2D, tile: Tile, colour: string): void {
  const room = tile.width - 20;
  const [x, y] = [tile.x + tile.width / 2, tile.y + tile.height / 2 + (tile.icon ? 42 : -6)];
  const fits = (words: string, size: number) => {
    context.font = `600 ${size}px ${FONT}`;
    return Math.min(1, room / context.measureText(words).width);
  };
  const scale = fits(tile.label, 34);
  if (scale > 0.85) return text(context, tile.label, x, y, 34 * scale, colour);
  const words = tile.label.split(" ");
  const half = Math.ceil(words.length / 2);
  const lines = [words.slice(0, half).join(" "), words.slice(half).join(" ")];
  const size = 30 * Math.min(...lines.map((line) => fits(line, 30)));
  lines.forEach((line, i) => text(context, line, x, y - 20 + i * 32, size, colour));
}

/** In the middle of the menu, for a title, the time or what's just been done */
function drawMiddle(context: CanvasRenderingContext2D, words: string, size: number): void {
  context.font = `600 ${size}px ${FONT}`;
  const wide = context.measureText(words).width;
  const scale = Math.min(1, (WIDTH - 100) / wide);
  const box = { width: Math.max(380, wide * scale + 90), height: size * 1.7 };
  const y = MIDDLE.y + MIDDLE.height / 2;
  context.fillStyle = TILE;
  roundedBox(context, { x: (WIDTH - box.width) / 2, y: y - box.height / 2, ...box }, box.height / 2);
  context.fill();
  text(context, words, WIDTH / 2, y, size * scale);
}

export function drawMenu(
  context: CanvasRenderingContext2D,
  page: Page,
  tiles: Tile[],
  lookedAt: Tile | undefined,
  timeline: Timeline,
  /** How much of the time it takes to choose it has passed */
  progress: number,
  /** What to say in place of the time */
  said?: string,
): void {
  context.clearRect(0, 0, WIDTH, HEIGHT);
  const title = titleOf(page);
  if (title) drawMiddle(context, title, 40);
  for (const tile of tiles) {
    if (tile.leaves) {
      drawLeaving(context, tile, tile === lookedAt, progress);
      continue;
    }
    context.fillStyle = tile === lookedAt ? TILE_LOOKED_AT : TILE;
    roundedBox(context, tile, 24);
    context.fill();
    if (tile.selected) {
      context.strokeStyle = SELECTED;
      context.lineWidth = 6;
      context.stroke();
    }
    const [x, y] = [tile.x + tile.width / 2, tile.y + tile.height / 2];
    const colour = tile.disabled ? DISABLED : "white";
    if (typeof tile.icon === "string") icon(context, tile.icon, x, y - 36, 80, colour);
    else
      tile.icon?.forEach((name, i) =>
        icon(context, name, x + (i ? 1 : -1) * Math.min(46, tile.width / 5), y - 36, 76, colour),
      );
    label(context, tile, colour);
    if (tile === lookedAt) drawProgress(context, tile, progress);
  }
  if (page === "timeline") drawTimeline(context, timeline);
  else if (page !== "wind" && !title) {
    drawMiddle(context, said ?? `${clock(timeline.time)} / ${clock(timeline.duration)}`, 36);
  }
}

/** What shows where the viewer's looking, filling up as they stare */
export function drawPointer(context: CanvasRenderingContext2D, size: number, progress: number): void {
  const middle = size / 2;
  context.clearRect(0, 0, size, size);
  context.beginPath();
  context.arc(middle, middle, size * 0.1, 0, 2 * Math.PI);
  context.fillStyle = "white";
  context.fill();
  context.lineWidth = size * 0.1;
  for (const [part, colour] of [
    [1, "rgb(255 255 255 / 35%)"],
    [progress, SELECTED],
  ] as const) {
    context.beginPath();
    context.arc(middle, middle, size * 0.38, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * part);
    context.strokeStyle = colour;
    context.stroke();
  }
}

export type Note = {
  words: string;
  icon?: IconName;
  /** How far through the video it is, from 0 to 1, to show on a timeline below the words */
  played?: number;
};

/** The words' part of the note, and how much there is below them for a timeline */
export const NOTE = { width: 960, height: 88, timeline: 74 };

export function drawNote(context: CanvasRenderingContext2D, { words, icon: picture, played }: Note): void {
  const { width, height, timeline } = NOTE;
  const middle = width / 2;
  context.clearRect(0, 0, width, height + timeline);
  context.font = `600 48px ${FONT}`;
  const wordsWide = context.measureText(words).width;
  const across = played === undefined ? Math.min(width, wordsWide + (picture ? 150 : 80)) : width;
  context.fillStyle = "rgb(0 0 0 / 70%)";
  const down = played === undefined ? height : height + timeline;
  roundedBox(context, { x: middle - across / 2, y: 0, width: across, height: down }, height / 2);
  context.fill();
  if (picture) icon(context, picture, middle - wordsWide / 2 - 10, height / 2, 52);
  text(context, words, middle + (picture ? 32 : 0), height / 2, 48);
  if (played === undefined) return;
  drawTimelineBar(context, { x: 50, y: height + 14, width: width - 100, height: 28 }, played, played);
}
