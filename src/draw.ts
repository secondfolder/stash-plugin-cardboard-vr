import { ICONS, type IconName } from "./icons.ts";
import { type Box, clock, HEIGHT, MIDDLE, type Page, TIMELINE, type Tile, WIDTH } from "./menu.ts";
import type { SpriteSheet } from "./scenes.ts";
import type { Screening } from "./vr-kind.ts";

const FONT = "-apple-system, sans-serif";
const TILE = "rgb(28 34 40 / 92%)";
const TILE_LOOKED_AT = "rgb(56 104 168 / 96%)";
const SELECTED = "#6db3ff";

function roundedBox(context: CanvasRenderingContext2D, { x, y, width, height }: Box, radius: number): void {
  context.beginPath();
  context.moveTo(x + radius, y);
  context.arcTo(x + width, y, x + width, y + height, radius);
  context.arcTo(x + width, y + height, x, y + height, radius);
  context.arcTo(x, y + height, x, y, radius);
  context.arcTo(x, y, x + width, y, radius);
  context.closePath();
}

function text(context: CanvasRenderingContext2D, words: string, x: number, y: number, size: number): void {
  context.fillStyle = "white";
  context.font = `600 ${size}px ${FONT}`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(words, x, y);
}

function icon(context: CanvasRenderingContext2D, name: IconName, x: number, y: number, size: number): void {
  const shape: string = ICONS[name];
  context.save();
  context.translate(x - size / 2, y - size / 2);
  context.scale(size / 24, size / 24);
  if (shape.startsWith("~")) {
    context.strokeStyle = "white";
    context.lineWidth = 2;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.stroke(new Path2D(shape.slice(1)));
  } else {
    context.fillStyle = "white";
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
  const box = { x: x - (width * scale) / 2, y: 8, width: width * scale, height: height * scale };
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
  text(context, clock(at), Math.max(100, Math.min(WIDTH - 100, place)), 212, 38);
}

const BAR = { height: 14, margin: 22 };

/** Along the bottom of a tile */
function drawProgress(context: CanvasRenderingContext2D, tile: Tile, progress: number): void {
  const { height, margin } = BAR;
  const width = tile.width - 2 * margin;
  const bar = { x: tile.x + margin, y: tile.y + tile.height - margin - height / 2, width, height };
  context.fillStyle = "rgb(255 255 255 / 30%)";
  roundedBox(context, bar, height / 2);
  context.fill();
  if (!progress) return;
  context.fillStyle = "white";
  roundedBox(context, { ...bar, width: Math.max(height, width * progress) }, height / 2);
  context.fill();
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
  for (const tile of tiles) {
    context.fillStyle = tile === lookedAt ? TILE_LOOKED_AT : TILE;
    roundedBox(context, tile, 24);
    context.fill();
    if (tile.selected) {
      context.strokeStyle = SELECTED;
      context.lineWidth = 6;
      context.stroke();
    }
    const [x, y] = [tile.x + tile.width / 2, tile.y + tile.height / 2];
    if (tile.icon) icon(context, tile.icon, x, y - 32, 80);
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
