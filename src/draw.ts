import { ICONS, type IconName } from "./icons.ts";
import { type Box, clock, EDGE, HEIGHT, MIDDLE, type Page, TIMELINE, type Tile, titleOf, WIDTH } from "./menu.ts";
import type { SpriteSheet } from "./scenes.ts";
import type { Screening } from "./vr-kind.ts";

const FONT = "-apple-system, sans-serif";
const TILE = "rgb(28 34 40 / 92%)";
const TILE_LOOKED_AT = "rgb(56 104 168 / 96%)";
const SELECTED = "#6db3ff";
const CLOSE = "rgb(240 243 246 / 96%)";
const CLOSE_LOOKED_AT = "white";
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
  const shape: string = ICONS[name];
  context.save();
  context.translate(x - size / 2, y - size / 2);
  context.scale(size / 24, size / 24);
  if (shape.startsWith("~")) {
    context.strokeStyle = colour;
    context.lineWidth = 2;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.stroke(new Path2D(shape.slice(1)));
  } else {
    context.fillStyle = colour;
    context.fill(new Path2D(shape));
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

function drawTimeline(context: CanvasRenderingContext2D, timeline: Timeline): void {
  const { time, duration, lookedAt } = timeline;
  const { x, y, width, height } = TIMELINE;
  context.fillStyle = TILE;
  roundedBox(context, { x: x - 30, y: y - 30, width: width + 60, height: height + 60 }, 24);
  context.fill();
  context.fillStyle = "rgb(255 255 255 / 30%)";
  roundedBox(context, TIMELINE, height / 2);
  context.fill();
  const played = duration ? Math.min(1, time / duration) : 0;
  context.fillStyle = SELECTED;
  roundedBox(context, { x, y, width: Math.max(height, width * played), height }, height / 2);
  context.fill();
  const at = lookedAt === undefined ? time : lookedAt * duration;
  const place = x + (duration ? at / duration : 0) * width;
  context.fillStyle = "white";
  context.fillRect(place - 3, y - 12, 6, height + 24);
  preview(context, timeline, at, Math.max(160, Math.min(WIDTH - 160, place)));
  text(context, `${clock(at)} / ${clock(duration)}`, Math.max(190, Math.min(WIDTH - 190, place)), EDGE + 212, 38);
}

const BAR = { height: 14, margin: 22 };

/** Along the bottom of a tile */
function drawProgress(context: CanvasRenderingContext2D, tile: Tile, progress: number): void {
  const { height } = BAR;
  const margin = tile.closes ? 12 : BAR.margin;
  const inset = tile.closes ? 50 : margin;
  const width = tile.width - 2 * inset;
  const bar = { x: tile.x + inset, y: tile.y + tile.height - margin - height / 2, width, height };
  context.fillStyle = tile.closes ? "rgb(20 26 32 / 20%)" : "rgb(255 255 255 / 30%)";
  roundedBox(context, bar, height / 2);
  context.fill();
  if (!progress) return;
  context.fillStyle = tile.closes ? DARK : "white";
  roundedBox(context, { ...bar, width: Math.max(height, width * progress) }, height / 2);
  context.fill();
}

/** Light and rounded, where the rest are dark */
function drawClose(context: CanvasRenderingContext2D, tile: Tile, lookedAt: boolean, progress: number): void {
  context.fillStyle = lookedAt ? CLOSE_LOOKED_AT : CLOSE;
  roundedBox(context, tile, tile.height / 2);
  context.fill();
  const y = tile.y + tile.height / 2 - (lookedAt ? 8 : 0);
  icon(context, "close", tile.x + 78, y, 56, DARK);
  text(context, tile.label, tile.x + tile.width / 2 + 28, y, 40, DARK);
  if (lookedAt) drawProgress(context, tile, progress);
}

function drawTitle(context: CanvasRenderingContext2D, title: string): void {
  context.font = `600 40px ${FONT}`;
  const width = Math.min(WIDTH, context.measureText(title).width + 90);
  context.fillStyle = TILE;
  roundedBox(context, { x: (WIDTH - width) / 2, y: EDGE - 84, width, height: 76 }, 38);
  context.fill();
  text(context, title, WIDTH / 2, EDGE - 46, 40);
}

export function drawMenu(
  context: CanvasRenderingContext2D,
  page: Page,
  tiles: Tile[],
  lookedAt: Tile | undefined,
  timeline: Timeline,
  /** How much of the time it takes to choose it has passed */
  progress: number,
): void {
  context.clearRect(0, 0, WIDTH, HEIGHT);
  const title = titleOf(page);
  if (title) drawTitle(context, title);
  for (const tile of tiles) {
    if (tile.closes) {
      drawClose(context, tile, tile === lookedAt, progress);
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
    if (typeof tile.icon === "string") icon(context, tile.icon, x, y - 32, 80);
    else tile.icon?.forEach((name, i) => icon(context, name, x + (i ? 46 : -46), y - 32, 76));
    text(context, tile.label, x, tile.icon ? y + 42 : y - 6, 34);
    if (tile === lookedAt) drawProgress(context, tile, progress);
  }
  if (page === "timeline") drawTimeline(context, timeline);
  else if (page !== "wind") {
    const times = `${clock(timeline.time)} / ${clock(timeline.duration)}`;
    const y = MIDDLE.y + MIDDLE.height / 2;
    context.fillStyle = TILE;
    roundedBox(context, { x: WIDTH / 2 - 190, y: y - 30, width: 380, height: 60 }, 30);
    context.fill();
    text(context, times, WIDTH / 2, y, 36);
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

export function drawNote(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  words: string,
  picture?: IconName,
): void {
  context.clearRect(0, 0, width, height);
  context.font = `600 48px ${FONT}`;
  const across = Math.min(width, context.measureText(words).width + (picture ? 150 : 80));
  context.fillStyle = "rgb(0 0 0 / 70%)";
  roundedBox(context, { x: (width - across) / 2, y: 0, width: across, height }, height / 2);
  context.fill();
  if (picture) icon(context, picture, (width - across) / 2 + 65, height / 2, 52);
  text(context, words, width / 2 + (picture ? 32 : 0), height / 2, 48);
}
