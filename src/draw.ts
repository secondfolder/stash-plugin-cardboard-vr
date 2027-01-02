import { type Icon, ICONS, type IconName } from "./icons.ts";
import {
  type Box,
  CARD_NAME,
  isKinds,
  isList,
  stareBoxOf,
  sizeOf,
  clock,
  GAP,
  hasTimeline,
  headingsOf,
  isAfterSkip,
  LIST,
  MIDDLE,
  type Page,
  REASONS,
  STUCK_WORDS_Y,
  TILES_TOP,
  TIMELINE,
  type Tile,
  WIDTH,
} from "./menu.ts";
import type { SpriteSheet } from "./scenes.ts";
import { eyesOf, partsOf, type Screening } from "./vr-kind.ts";

const FONT = "-apple-system, sans-serif";
const TILE = "rgb(28 34 40 / 92%)";
const TILE_LOOKED_AT = "rgb(56 104 168 / 96%)";
/** It can be over the tiles */
const BUTTON = "rgb(255 255 255 / 16%)";
/** And this is over pictures */
const CARD_BUTTON = "rgb(12 16 20 / 75%)";
const PREVIEW = "rgb(12 16 20)";
/** Unlike the line for where it is, and seen on both parts of the timeline */
const MARKER = "#ffc73a";
const STAR = "#ffc73a";
const DISABLED = "rgb(255 255 255 / 30%)";
const SELECTED = "#6db3ff";
const LEAVE = "rgb(240 243 246 / 96%)";
const LEAVE_LOOKED_AT = "white";
const DARK = "#141a20";
/** Stands out from the menu, and from most videos */
const ISSUE = "#ffc73a";
/** How much room there is for what the video's waiting for, above the menu's tiles */
const STATUS = { size: 44, line: 54, room: 960 };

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
  /** Where it starts in the video, in seconds. The times are from there */
  from?: number;
  time: number;
  duration: number;
  lookedAt?: number;
  /** Where the markers are, from 0 to 1 */
  markers: readonly number[];
  /** The names of those that are looked at */
  names?: string;
  sprites?: SpriteSheet;
  /** One eye's view of exactly what's there, if there is one, rather than the closest of those */
  picture?: HTMLCanvasElement;
  screening?: Screening;
};

/** One eye's view of the video at a time */
function frameAt(
  { picture, sprites, screening }: Timeline,
  time: number,
): (Box & { image: CanvasImageSource }) | undefined {
  if (picture) return { image: picture, x: 0, y: 0, width: picture.width, height: picture.height };
  const frame = sprites?.frames.findLast(({ from }) => from <= time);
  if (!sprites || !frame) return undefined;
  const { x, y, width, height } = frame;
  const { part } = eyesOf(screening ? partsOf(screening).layout : "Mono");
  return { image: sprites.image, x, y, width: width * part.x, height: height * part.y };
}

/**
 * What's at the time that's looked at, above the timeline: one eye's view of its frame, if there is one, the time, and the
 * names of any markers
 */
function preview(context: CanvasRenderingContext2D, timeline: Timeline, time: number, place: number): void {
  const { names } = timeline;
  const frame = frameAt(timeline, (timeline.from ?? 0) + time);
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
  if (!frame) return;
  const { width, height } = frame;
  const scale = Math.min(300 / width, 170 / height);
  const [wide, high] = [width * scale, height * scale];
  const picture = { x: x - wide / 2, y: bottom - words - high, width: wide, height: high };
  context.save();
  roundedBox(context, picture, 12);
  context.clip();
  context.drawImage(frame.image, frame.x, frame.y, width, height, picture.x, picture.y, wide, high);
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
  if (!progress) return;
  const { height } = BAR;
  const round = tile.leaves && tile.width === tile.height;
  const margin = tile.preview ? 14 : round ? 24 : tile.leaves ? 12 : BAR.margin;
  const inset = tile.card ? 14 : tile.leaves ? 50 : margin;
  const width = tile.width - 2 * inset;
  const bar = { x: tile.x + inset, y: tile.y + tile.height - margin - height / 2, width, height };
  context.fillStyle = tile.leaves ? "rgb(20 26 32 / 20%)" : "rgb(255 255 255 / 30%)";
  roundedBox(context, bar, height / 2);
  context.fill();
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
  if (tile.width === tile.height) {
    const x = tile.x + tile.width / 2;
    if (typeof tile.icon === "string") icon(context, tile.icon, x, y - 20, 56, DARK);
    text(context, tile.label, x, y + 30, 32, DARK);
    if (lookedAt) drawProgress(context, tile, progress);
    return;
  }
  const scale = tile.height / 100;
  if (typeof tile.icon === "string") icon(context, tile.icon, tile.x + 78 * scale, y, 56 * scale, DARK);
  text(context, tile.label, tile.x + tile.width / 2 + 28 * scale, y, 40 * scale, DARK);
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

/** Fills the box with the middle of it */
function drawCover(
  context: CanvasRenderingContext2D,
  box: Box,
  radius: number,
  picture: HTMLCanvasElement | undefined,
  /** Whether to leave space around it, rather than cut off what doesn't fit */
  whole = false,
): void {
  context.save();
  roundedBox(context, box, radius);
  context.clip();
  context.fillStyle = PREVIEW;
  context.fillRect(box.x, box.y, box.width, box.height);
  if (picture) {
    const scales = [box.width / picture.width, box.height / picture.height];
    const scale = whole ? Math.min(...scales) : Math.max(...scales);
    const [width, height] = [picture.width * scale, picture.height * scale];
    context.drawImage(picture, box.x + (box.width - width) / 2, box.y + (box.height - height) / 2, width, height);
  }
  context.restore();
}

/** A few words at the top right of a picture */
function drawCorner(context: CanvasRenderingContext2D, picture: Box, words: string, size: number): void {
  context.font = `600 ${size}px ${FONT}`;
  const width = context.measureText(words).width + size * 0.9;
  const height = Math.round(size * 1.45);
  const corner = { x: picture.x + picture.width - width - 10, y: picture.y + 10, width, height };
  context.fillStyle = "rgb(12 16 20 / 75%)";
  roundedBox(context, corner, 12);
  context.fill();
  text(context, words, corner.x + width / 2, corner.y + height / 2 + 1, size);
}

/** Along the bottom of a picture, for the video that a marker's in */
function drawCaption(context: CanvasRenderingContext2D, picture: Box, words: string): void {
  const size = 26;
  const height = 42;
  context.save();
  roundedBox(context, picture, 18);
  context.clip();
  context.fillStyle = "rgb(12 16 20 / 75%)";
  const y = picture.y + picture.height - height;
  context.fillRect(picture.x, y, picture.width, height);
  context.restore();
  context.font = `600 ${size}px ${FONT}`;
  text(context, shorten(context, words, picture.width - 36), picture.x + picture.width / 2, y + height / 2 + 1, size);
}

/** One of several that are joined together, of which one's chosen */
function drawJoined(context: CanvasRenderingContext2D, tile: Tile, lookedAt: boolean, progress: number): void {
  const { x, y, width, height, joined, selected } = tile;
  context.save();
  context.beginPath();
  context.rect(x, y, width, height);
  context.clip();
  // Its other end is where the next one starts, and so isn't round
  roundedBox(context, { x, y: joined === "top" ? y : y - height, width, height: 2 * height }, 24);
  context.fillStyle = lookedAt ? TILE_LOOKED_AT : selected ? SELECTED : TILE;
  context.fill();
  context.restore();
  text(
    context,
    tile.label,
    x + width / 2,
    y + height / 2 - (lookedAt ? 8 : 0),
    34,
    selected && !lookedAt ? DARK : "white",
  );
  if (lookedAt) drawProgress(context, tile, progress);
}

/** One of many: a big picture, with how long it is in the corner, and its name below */
function drawCard(context: CanvasRenderingContext2D, tile: Tile, picture: HTMLCanvasElement | undefined): void {
  const inset = 6;
  const box = {
    x: tile.x + inset,
    y: tile.y + inset,
    width: tile.width - 2 * inset,
    height: tile.height - CARD_NAME - inset,
  };
  drawCover(context, box, 18, picture);
  if (tile.corner) drawCorner(context, box, tile.corner, 26);
  if (tile.caption) drawCaption(context, box, tile.caption);
  context.font = `600 32px ${FONT}`;
  const name = shorten(context, tile.label, tile.width - 30);
  text(context, name, tile.x + tile.width / 2, tile.y + tile.height - CARD_NAME / 2 + 1, 32);
}

/** What the video would look like, which can be looked at without choosing it. Its name below is a button for that */
function drawPreview(
  context: CanvasRenderingContext2D,
  tile: Tile,
  lookedAt: boolean,
  progress: number,
  picture: HTMLCanvasElement | undefined,
): void {
  const inset = 6;
  const button = stareBoxOf(tile);
  const inside = { x: tile.x + inset, width: tile.width - 2 * inset };
  const box = { ...inside, y: tile.y + inset, height: button.y - tile.y - inset };
  drawCover(context, box, 18, picture, tile.preview === "original");
  if (tile.corner) drawCorner(context, box, tile.corner, 44);
  const name = { ...inside, y: button.y + inset, height: button.height - 2 * inset };
  if (!tile.disabled) {
    context.fillStyle = lookedAt ? TILE_LOOKED_AT : BUTTON;
    roundedBox(context, name, 18);
    context.fill();
  }
  text(context, tile.label, name.x + name.width / 2, name.y + name.height / 2 - (lookedAt ? 8 : 0), 56);
  if (lookedAt) drawProgress(context, tile, progress);
}

const SCROLLED_HEIGHT = 640;
/** How far through a list it is, beside the middle of it */
function drawScrolled(context: CanvasRenderingContext2D, { from, shown }: Scrolled): void {
  const bar = { x: LIST.x + LIST.width + 5, width: 6 };
  const top = LIST.y + (LIST.height - SCROLLED_HEIGHT) / 2;
  context.fillStyle = "rgb(255 255 255 / 20%)";
  roundedBox(context, { ...bar, y: top, height: SCROLLED_HEIGHT }, 3);
  context.fill();
  const height = Math.max(40, SCROLLED_HEIGHT * shown);
  const part = shown < 1 ? from / (1 - shown) : 0;
  context.fillStyle = "white";
  roundedBox(context, { ...bar, y: top + (SCROLLED_HEIGHT - height) * part, height }, 3);
  context.fill();
}

const FADE_HEIGHT = 260;
/** Lists have no ends to see, and fade out instead */
function fadeEnds(context: CanvasRenderingContext2D): void {
  context.save();
  context.globalCompositeOperation = "destination-out";
  for (const [end, inside] of [
    [LIST.y, LIST.y + FADE_HEIGHT],
    [LIST.y + LIST.height, LIST.y + LIST.height - FADE_HEIGHT],
  ] as const) {
    const fade = context.createLinearGradient(0, end, 0, inside);
    fade.addColorStop(0, "black");
    fade.addColorStop(1, "transparent");
    context.fillStyle = fade;
    context.fillRect(0, Math.min(end, inside), LIST.x * 2 + LIST.width, FADE_HEIGHT);
  }
  context.restore();
}

/** One of a list: a small picture, with its name beside that */
function drawRow(context: CanvasRenderingContext2D, tile: Tile, picture: HTMLCanvasElement | undefined): void {
  const inset = 7;
  const box = { x: tile.x + inset, y: tile.y + inset, width: 256, height: tile.height - 2 * inset };
  if (!tile.plain) drawCover(context, box, 14, picture);
  const x = tile.plain ? tile.x + 36 : box.x + box.width + 24;
  context.font = `600 36px ${FONT}`;
  const lines = inTwoLines(context, tile.label, stareBoxOf(tile).x - 20 - x);
  context.fillStyle = "white";
  context.textAlign = "left";
  context.textBaseline = "middle";
  for (const [i, line] of lines.entries()) {
    context.fillText(line, x, tile.y + tile.height / 2 + (i - (lines.length - 1) / 2) * 42);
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

/** In the middle of the menu, for the video's title or what's just been done. Each of the words is on a line of its own */
function drawMiddle(
  context: CanvasRenderingContext2D,
  words: readonly string[],
  size: number,
  y = MIDDLE.y + MIDDLE.height / 2,
): void {
  context.font = `600 ${size}px ${FONT}`;
  const lines = words.map((line) => {
    const shown = shorten(context, line, (WIDTH - 130) / SMALLEST);
    const wide = context.measureText(shown).width;
    return { shown, wide, scale: Math.min(1, (WIDTH - 130) / wide) };
  });
  const apart = size * 1.2;
  const below = ((lines.length - 1) * apart) / 2;
  const widest = Math.max(...lines.map(({ wide, scale }) => wide * scale));
  const box = { width: Math.max(380, widest + 90), height: size * 1.7 + 2 * below };
  context.fillStyle = TILE;
  roundedBox(context, { x: (WIDTH - box.width) / 2, y: y - box.height / 2, ...box }, (size * 1.7) / 2);
  context.fill();
  for (const [i, { shown, scale }] of lines.entries()) {
    text(context, shown, WIDTH / 2, y - below + i * apart, size * scale);
  }
}

/** What the video's waiting for, and whether that seems to be a problem */
export type VideoStatus = { words: string; isIssue: boolean };

/** Above the menu's tiles, so that the title can stay in the middle */
function drawStatus(context: CanvasRenderingContext2D, { words, isIssue }: VideoStatus, tiles: readonly Tile[]): void {
  const { size, line, room } = STATUS;
  const forIcon = isIssue ? 80 : 0;
  const bottom = Math.min(TILES_TOP, ...tiles.map((tile) => tile.y)) - GAP;
  context.font = `600 ${size}px ${FONT}`;
  // Some pages only have room for one line above their tiles
  const lines = bottom > 2 * line + 28 ? noteLines(context, words, room) : [words];
  const wide = Math.max(...lines.map((each) => context.measureText(each).width));
  const scale = Math.min(1, (WIDTH - 110 - forIcon) / wide);
  const box = { width: wide * scale + forIcon + 90, height: lines.length * line + 28 };
  const x = (WIDTH - box.width) / 2;
  const y = bottom - box.height;
  context.fillStyle = isIssue ? ISSUE : TILE;
  roundedBox(context, { x, y, ...box }, 40);
  context.fill();
  const colour = isIssue ? DARK : "white";
  if (isIssue) icon(context, "warning", x + 72, y + box.height / 2, 72, colour);
  for (const [i, each] of lines.entries()) {
    text(context, each, (WIDTH + forIcon) / 2, y + 14 + (i + 0.5) * line, size * scale, colour);
  }
}

/** What the video seems to be, and why, for the viewer to judge */
function drawReasons(context: CanvasRenderingContext2D, { title, lines }: { title: string; lines: string[] }): void {
  context.fillStyle = TILE;
  roundedBox(context, REASONS, 24);
  context.fill();
  const [x, room] = [REASONS.x + 44, REASONS.width - 88];
  context.textAlign = "left";
  context.textBaseline = "middle";
  context.fillStyle = "white";
  context.font = `600 60px ${FONT}`;
  context.fillText(shorten(context, title, room), x, REASONS.y + 64);
  context.font = `500 46px ${FONT}`;
  let y = REASONS.y + 148;
  for (const line of lines) {
    for (const part of inTwoLines(context, line, room)) {
      context.fillText(part, x, y);
      y += 54;
    }
    y += 16;
  }
}

/** How far down a list starts being seen, and how much of it is, both as parts of the whole list */
export type Scrolled = { from: number; shown: number };

export function drawMenu(
  context: CanvasRenderingContext2D,
  page: Page,
  tiles: Tile[],
  lookedAt: Tile | undefined,
  timeline: Timeline,
  /** How much of the time it takes to choose it has passed. Undefined if it isn't being chosen */
  progress: number | undefined,
  /** What to say in the middle of it, in lines */
  middle: readonly string[] = [],
  coverOf?: (tile: Tile) => HTMLCanvasElement | undefined,
  scrolled?: Scrolled,
  reasons?: { title: string; lines: string[] },
  status?: VideoStatus,
): void {
  const { width: pageWidth, height: pageHeight } = sizeOf(page);
  context.clearRect(0, 0, pageWidth, pageHeight);
  for (const { words, y } of headingsOf(page)) heading(context, words, pageWidth / 2, y, isKinds(page) ? 56 : 28);
  for (const tile of tiles) {
    context.save();
    if (tile.within) {
      const { x, y, width, height } = tile.within;
      context.beginPath();
      // With room for the line around a chosen one
      context.rect(x - 3, y - 3, width + 6, height + 6);
      context.clip();
    }
    if (tile.star === undefined) drawTile(context, tile, tile === lookedAt, progress, coverOf);
    else drawStar(context, tile, lookedAt, progress ?? 0);
    context.restore();
  }
  if (reasons) drawReasons(context, reasons);
  if (isList(page)) fadeEnds(context);
  if (scrolled) drawScrolled(context, scrolled);
  if (
    (page === "main" ||
      page === "more" ||
      page === "display" ||
      page === "quality" ||
      page === "rate" ||
      page === "browse" ||
      page === "saved") &&
    middle.length
  ) {
    drawMiddle(context, middle, 36, isList(page) ? LIST.y + LIST.height / 2 : undefined);
  }
  if (status) drawStatus(context, status, tiles);
  // Just above it, where what's looked at on it goes
  if (isAfterSkip(page) && middle.length && timeline.lookedAt === undefined)
    drawMiddle(context, middle, 44, TIMELINE.y - 86);
  if (page === "stuck" && middle.length) {
    context.font = `600 52px ${FONT}`;
    const lines = middle.flatMap((line) => noteLines(context, line, 800));
    drawMiddle(context, lines, 52, STUCK_WORDS_Y);
  }
  if (hasTimeline(page)) drawTimeline(context, timeline);
}

/** Over the video, so it has something behind it */
function heading(context: CanvasRenderingContext2D, words: string, x: number, y: number, size: number): void {
  context.font = `600 ${size}px ${FONT}`;
  const width = context.measureText(words).width + 50;
  const height = size + 10;
  context.fillStyle = TILE;
  roundedBox(context, { x: x - width / 2, y: y - height / 2, width, height }, height / 2);
  context.fill();
  text(context, words, x, y + 1, size);
}

/** What to stare at to play one of a list's videos, so that the rest of it can be looked at and read */
function drawPlayButton(context: CanvasRenderingContext2D, tile: Tile, progress: number | undefined): void {
  const box = stareBoxOf(tile);
  context.fillStyle = progress === undefined ? (tile.card ? CARD_BUTTON : BUTTON) : TILE_LOOKED_AT;
  roundedBox(context, box, 20);
  context.fill();
  icon(context, typeof tile.icon === "string" ? tile.icon : "play", box.x + box.width / 2, box.y + box.height / 2, 54);
  if (!progress) return;
  const bar = { x: box.x + 12, y: box.y + box.height - 18, width: (box.width - 24) * progress, height: 8 };
  context.fillStyle = "white";
  roundedBox(context, bar, 4);
  context.fill();
}

/** Filled in as far as the rating goes, and lightly as far as the one that's looked at */
function drawStar(context: CanvasRenderingContext2D, tile: Tile, lookedAt: Tile | undefined, progress: number): void {
  const { path, width, height } = ICONS.star;
  const isLookedAt = tile === lookedAt;
  const scale = ((isLookedAt ? 0.84 : 0.74) * tile.height) / height;
  const shape = new Path2D(path);
  context.save();
  context.translate(tile.x + tile.width / 2 - (width * scale) / 2, tile.y + tile.height / 2 - (height * scale) / 2);
  context.scale(scale, scale);
  context.lineJoin = "round";
  // Dark behind it, for bright videos
  context.fillStyle = TILE;
  context.strokeStyle = TILE;
  context.lineWidth = 90;
  context.stroke(shape);
  context.fill(shape);
  if (lookedAt?.star !== undefined && tile.x <= lookedAt.x) {
    context.fillStyle = "rgb(255 255 255 / 30%)";
    context.fill(shape);
  }
  context.save();
  context.beginPath();
  context.rect(0, 0, width * (tile.star ?? 0), height);
  context.clip();
  context.fillStyle = STAR;
  context.fill(shape);
  context.restore();
  context.strokeStyle = tile.star ? STAR : "white";
  context.lineWidth = 26;
  context.stroke(shape);
  context.restore();
  if (isLookedAt) drawProgress(context, tile, progress);
}

/** @param progress Undefined if it's looked at, but not where it can be chosen */
function drawTile(
  context: CanvasRenderingContext2D,
  tile: Tile,
  lookedAt: boolean,
  progress: number | undefined,
  coverOf?: (tile: Tile) => HTMLCanvasElement | undefined,
): void {
  if (tile.leaves) return drawLeaving(context, tile, lookedAt, progress ?? 0);
  if (tile.joined) return drawJoined(context, tile, lookedAt, progress ?? 0);
  context.fillStyle = lookedAt && !tile.preview ? TILE_LOOKED_AT : TILE;
  roundedBox(context, tile, 24);
  context.fill();
  if (tile.selected) {
    context.strokeStyle = SELECTED;
    context.lineWidth = 6;
    context.stroke();
  }
  if (tile.preview) return drawPreview(context, tile, lookedAt, progress ?? 0, coverOf?.(tile));
  const [x, y] = [tile.x + tile.width / 2, tile.y + tile.height / 2];
  const colour = tile.disabled ? DISABLED : "white";
  if (tile.row || tile.card) {
    (tile.row ? drawRow : drawCard)(context, tile, coverOf?.(tile));
    if (!tile.disabled) drawPlayButton(context, tile, lookedAt ? progress : undefined);
  } else {
    if (typeof tile.icon === "string") icon(context, tile.icon, x, y - 36, 80, colour);
    else
      tile.icon?.forEach((name, i) => {
        icon(context, name, x + (i ? 1 : -1) * Math.min(46, tile.width / 5), y - 36, 76, colour);
      });
    label(context, tile, colour);
  }
  if (lookedAt && !tile.row && !tile.card) drawProgress(context, tile, progress ?? 0);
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

/**
 * How much there is for the words, and below them for a timeline. Without a timeline the words can have all of it. Phones
 * in headsets show little detail, so they're big
 */
export const NOTE = { width: 960, height: 88, timeline: 74 };
const NOTE_LINE = 72;

/** In two lines if it's too long for one */
function noteLines(context: CanvasRenderingContext2D, words: string, room: number): string[] {
  if (context.measureText(words).width <= room) return [words];
  const all = words.split(" ");
  const breaks = all.map((_, i) => [all.slice(0, i).join(" "), all.slice(i).join(" ")] as const).slice(1);
  const longest = (lines: readonly string[]) => Math.max(...lines.map((line) => context.measureText(line).width));
  const evenest = breaks.sort((a, b) => longest(a) - longest(b))[0];
  return evenest ? [...evenest] : [words];
}

export function drawNote(
  context: CanvasRenderingContext2D,
  { words, icon: picture, played, markers = [] }: Note,
): void {
  const { width, height, timeline } = NOTE;
  const middle = width / 2;
  const timed = played !== undefined;
  context.clearRect(0, 0, width, height + timeline);
  const size = timed ? 48 : 60;
  context.font = `600 ${size}px ${FONT}`;
  const padding = picture ? 150 : 80;
  const lines = timed ? [words] : noteLines(context, words, width - padding);
  const wordsWide = Math.max(...lines.map((line) => context.measureText(line).width));
  const scale = Math.min(1, (width - padding) / wordsWide);
  const across = timed ? width : wordsWide * scale + padding;
  const down = timed ? height + timeline : height + (lines.length - 1) * NOTE_LINE;
  context.fillStyle = "rgb(0 0 0 / 70%)";
  roundedBox(context, { x: middle - across / 2, y: 0, width: across, height: down }, height / 2);
  context.fill();
  if (picture) icon(context, picture, middle - (wordsWide * scale) / 2 - 10, height / 2, 52);
  const x = middle + (picture ? 32 : 0);
  for (const [i, line] of lines.entries()) text(context, line, x, height / 2 + i * NOTE_LINE, size * scale);
  if (!timed) return;
  drawTimelineBar(context, { x: 50, y: height + 14, width: width - 100, height: 28 }, played, played, markers);
}
