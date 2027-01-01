import { type Icon, ICONS, type IconName } from "./icons.ts";
import {
  type Box,
  clock,
  HEIGHT,
  hasTimeline,
  isAside,
  MIDDLE,
  type Page,
  TIMELINE,
  type Tile,
  titleOf,
  WIDTH,
} from "./menu.ts";
import type { SpriteSheet } from "./scenes.ts";
import type { Screening } from "./vr-kind.ts";

const FONT = "-apple-system, sans-serif";
const TILE = "rgb(28 34 40 / 92%)";
const TILE_LOOKED_AT = "rgb(56 104 168 / 96%)";
/** It can be over the tiles */
const PREVIEW = "rgb(12 16 20)";
/** Unlike the line for where it is, and seen on both parts of the timeline */
const MARKER = "#ffc73a";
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
  /** Where the markers are, from 0 to 1 */
  markers: readonly number[];
  /** The names of those that are looked at */
  names?: string;
  sprites?: SpriteSheet;
  screening?: Screening;
};

/**
 * What's at the time that's looked at, above the timeline: one eye's view of its frame, if there is one, the time, and the
 * names of any markers
 */
function preview(context: CanvasRenderingContext2D, timeline: Timeline, time: number, place: number): void {
  const { sprites, screening, names } = timeline;
  const frame = sprites?.frames.findLast(({ from }) => from <= time);
  context.font = `600 32px ${FONT}`;
  const named = names && shorten(context, names, 560);
  const namesWide = named ? context.measureText(named).width + 40 : 0;
  const words = named ? 104 : 64;
  const box = { width: Math.max(frame ? 330 : 190, namesWide), height: words + (frame ? 182 : 0) };
  const x = Math.max(box.width / 2 + 10, Math.min(WIDTH - box.width / 2 - 10, place));
  const bottom = TIMELINE.y - 46;
  context.fillStyle = PREVIEW;
  roundedBox(context, { x: x - box.width / 2, y: bottom - box.height, ...box }, 20);
  context.fill();
  text(context, clock(time), x, bottom - 31, 38);
  if (named) text(context, named, x, bottom - 75, 32, MARKER);
  if (!sprites || !frame) return;
  const width = screening === "180 LR" ? frame.width / 2 : frame.width;
  const height = screening === "360 TB" ? frame.height / 2 : frame.height;
  const scale = Math.min(300 / width, 170 / height);
  const [wide, high] = [width * scale, height * scale];
  const picture = { x: x - wide / 2, y: bottom - words - high, width: wide, height: high };
  context.save();
  roundedBox(context, picture, 12);
  context.clip();
  context.drawImage(sprites.image, frame.x, frame.y, width, height, picture.x, picture.y, wide, high);
  context.restore();
}

/** How much has played, with a line across it at a place of its own, and the markers. All from 0 to 1 */
function drawTimelineBar(
  context: CanvasRenderingContext2D,
  box: Box,
  played: number,
  at: number,
  markers: readonly number[],
): number {
  const { x, y, width, height } = box;
  context.fillStyle = "rgb(255 255 255 / 30%)";
  roundedBox(context, box, height / 2);
  context.fill();
  context.fillStyle = SELECTED;
  roundedBox(context, { x, y, width: Math.max(height, width * played), height }, height / 2);
  context.fill();
  for (const marker of markers) {
    const middle = x + marker * width;
    context.fillStyle = DARK;
    context.fillRect(middle - 5, y, 10, height);
    context.fillStyle = MARKER;
    context.fillRect(middle - 3, y, 6, height);
  }
  const place = x + at * width;
  context.fillStyle = "white";
  context.fillRect(place - 3, y - 12, 6, height + 24);
  return place;
}

function drawTimeline(context: CanvasRenderingContext2D, timeline: Timeline): void {
  const { time, duration, lookedAt } = timeline;
  const { x, y, width, height } = TIMELINE;
  // Room for a time at each end
  const end = 150;
  context.fillStyle = TILE;
  roundedBox(context, { x: x - end, y: y - 30, width: width + 2 * end, height: height + 60 }, 24);
  context.fill();
  text(context, clock(time), x - end / 2 - 4, y + height / 2, 32);
  text(context, clock(duration), x + width + end / 2 + 4, y + height / 2, 32);
  const played = duration ? Math.min(1, time / duration) : 0;
  const place = drawTimelineBar(context, TIMELINE, played, lookedAt ?? played, timeline.markers);
  if (lookedAt !== undefined) preview(context, timeline, lookedAt * duration, place);
}

const BAR = { height: 14, margin: 22 };

/** Along the bottom of a tile */
function drawProgress(context: CanvasRenderingContext2D, tile: Tile, progress: number): void {
  // Rows have their words where it would be
  const height = tile.row ? 8 : BAR.height;
  const margin = tile.row ? 8 : tile.leaves ? 12 : BAR.margin;
  const inset = tile.leaves ? 50 : margin;
  const start = tile.row ? 155 : inset;
  const width = tile.width - start - inset;
  const bar = { x: tile.x + start, y: tile.y + tile.height - margin - height / 2, width, height };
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
  const scaleToFit = (part: string, px: number) => {
    context.font = `600 ${px}px ${FONT}`;
    return Math.min(1, room / context.measureText(part).width);
  };
  const scale = scaleToFit(tile.label, 34);
  if (scale > 0.85) return text(context, tile.label, x, y, 34 * scale, colour);
  const words = tile.label.split(" ");
  const half = Math.ceil(words.length / 2);
  const lines = [words.slice(0, half).join(" "), words.slice(half).join(" ")];
  const size = 30 * Math.min(...lines.map((line) => scaleToFit(line, 30)));
  for (const [i, line] of lines.entries()) text(context, line, x, y - 20 + i * 32, size, colour);
}

/** In two lines if it has to be, and then cut off */
function inTwoLines(context: CanvasRenderingContext2D, words: string, room: number): string[] {
  const fits = (line: string) => context.measureText(line).width <= room;
  if (fits(words)) return [words];
  // Files' names have no spaces to break at
  const parts = words.split(/(?<=[\s._-])/);
  let first = "";
  while (parts.length > 1 && fits(first + parts[0])) first += parts.shift();
  return first ? [first.trimEnd(), shorten(context, parts.join(""), room)] : [shorten(context, words, room)];
}

/** One of a list: a small picture, with its name beside that */
function drawRow(context: CanvasRenderingContext2D, tile: Tile, picture: HTMLImageElement | undefined): void {
  const inset = 7;
  const box = { x: tile.x + inset, y: tile.y + inset, width: 128, height: tile.height - 2 * inset };
  context.save();
  roundedBox(context, box, 14);
  context.clip();
  context.fillStyle = PREVIEW;
  context.fillRect(box.x, box.y, box.width, box.height);
  if (picture) {
    const scale = Math.max(box.width / picture.naturalWidth, box.height / picture.naturalHeight);
    const [width, height] = [picture.naturalWidth * scale, picture.naturalHeight * scale];
    context.drawImage(picture, box.x + (box.width - width) / 2, box.y + (box.height - height) / 2, width, height);
  }
  context.restore();
  const x = box.x + box.width + 20;
  context.font = `600 30px ${FONT}`;
  const lines = inTwoLines(context, tile.label, tile.x + tile.width - 20 - x);
  context.fillStyle = "white";
  context.textAlign = "left";
  context.textBaseline = "middle";
  for (const [i, line] of lines.entries()) {
    context.fillText(line, x, tile.y + tile.height / 2 + (i - (lines.length - 1) / 2) * 34);
  }
}

/** How much smaller long words can get in the middle of the menu, before they're cut off */
const SMALLEST = 0.75;

function shorten(context: CanvasRenderingContext2D, words: string, room: number): string {
  if (context.measureText(words).width <= room) return words;
  const letters = [...words];
  while (letters.length && context.measureText(`${letters.join("")}…`).width > room) letters.pop();
  return `${letters.join("").trimEnd()}…`;
}

/** In the middle of the menu, for a question, the video's title or what's just been done */
function drawMiddle(
  context: CanvasRenderingContext2D,
  words: string,
  size: number,
  y = MIDDLE.y + MIDDLE.height / 2,
): void {
  context.font = `600 ${size}px ${FONT}`;
  const shown = shorten(context, words, (WIDTH - 130) / SMALLEST);
  const wide = context.measureText(shown).width;
  const scale = Math.min(1, (WIDTH - 130) / wide);
  const box = { width: Math.max(380, wide * scale + 90), height: size * 1.7 };
  context.fillStyle = TILE;
  roundedBox(context, { x: (WIDTH - box.width) / 2, y: y - box.height / 2, ...box }, box.height / 2);
  context.fill();
  text(context, shown, WIDTH / 2, y, size * scale);
}

export function drawMenu(
  context: CanvasRenderingContext2D,
  page: Page,
  tiles: Tile[],
  lookedAt: Tile | undefined,
  timeline: Timeline,
  /** How much of the time it takes to choose it has passed */
  progress: number,
  /** What to say in the middle of it */
  middle?: string,
  pictureAt?: (address: string) => HTMLImageElement | undefined,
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
    if (tile.row) {
      drawRow(context, tile, tile.picture ? pictureAt?.(tile.picture) : undefined);
      if (tile === lookedAt) drawProgress(context, tile, progress);
      continue;
    }
    const [x, y] = [tile.x + tile.width / 2, tile.y + tile.height / 2];
    const colour = tile.disabled ? DISABLED : "white";
    if (typeof tile.icon === "string") icon(context, tile.icon, x, y - 36, 80, colour);
    else
      tile.icon?.forEach((name, i) => {
        icon(context, name, x + (i ? 1 : -1) * Math.min(46, tile.width / 5), y - 36, 76, colour);
      });
    label(context, tile, colour);
    if (tile === lookedAt) drawProgress(context, tile, progress);
  }
  if ((page === "main" || page === "more" || page === "display") && middle) {
    drawMiddle(context, middle, 36);
  }
  // Just above it, where what's looked at on it goes
  if (isAside(page) && middle && timeline.lookedAt === undefined) drawMiddle(context, middle, 44, TIMELINE.y - 86);
  if (hasTimeline(page)) drawTimeline(context, timeline);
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
  /** Where the markers are on it */
  markers?: readonly number[];
};

/** The words' part of the note, and how much there is below them for a timeline */
export const NOTE = { width: 960, height: 88, timeline: 74 };

export function drawNote(
  context: CanvasRenderingContext2D,
  { words, icon: picture, played, markers = [] }: Note,
): void {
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
  drawTimelineBar(context, { x: 50, y: height + 14, width: width - 100, height: 28 }, played, played, markers);
}
