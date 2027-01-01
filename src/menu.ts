import type { IconName } from "./icons.ts";
import { type Queued, SHOWN } from "./queue.ts";
import type { Screening } from "./vr-kind.ts";

/** What can be done from the menu */
export type Action =
  | { do: "pause" | "next" | "previous" | "recentre" | "exit" | "o" | "mute" | "bigger" | "smaller" }
  | { do: "open"; page: Page }
  | { do: "marker"; direction: 1 | -1 }
  /** By so many mm */
  | { do: "lenses"; by: number }
  /** By so many percent, or back to what it was */
  | { do: "picture"; by: number | "normal" }
  | { do: "wind" }
  /** The one with this number */
  | { do: "queued"; number: number }
  | { do: "queue"; direction: 1 | -1 }
  | { do: "close" }
  | { do: "show"; as: Screening };

/**
 * "unsure" is "kind", when it's the plugin that's asking. "skipped" is the timeline for a moment after skipping, and "kept"
 * is the same once it's been looked at, when it stays
 */
export type Page = "main" | "more" | "display" | "queue" | "kind" | "unsure" | "timeline" | "wind" | "skipped" | "kept";

export type Box = { x: number; y: number; width: number; height: number };
export type Tile = Box & {
  label: string;
  /** Two go side by side */
  icon?: IconName | readonly [IconName, IconName];
  action: Action;
  /** Whether to do it again for as long as it's looked at */
  repeats?: boolean;
  selected?: boolean;
  /** Greyed out, as it can't be done just now */
  disabled?: boolean;
  /** Where a picture to show in it is. It's then a row of a list, with its words beside that */
  picture?: string;
  row?: boolean;
  /** For getting out of the page, so it looks nothing like the others */
  leaves?: boolean;
};

/** What the menu shows depends on */
export type Status = {
  paused: boolean;
  muted: boolean;
  hasNext: boolean;
  hasPrevious: boolean;
  hasMarkers: boolean;
  /** Whether there's one further on, and further back */
  nextMarker: boolean;
  previousMarker: boolean;
  /** Whether the O count has been added to from here */
  addedO: boolean;
  screening?: Screening;
  /** How the picture's lined up with the lenses */
  fit?: Fit;
  hasQueue?: boolean;
  /** What's on the queue's page */
  queue?: { items: Queued[]; earlier: boolean; later: boolean };
};

export type Fit = { lensesMm: number; picturePercent: number };

/** Headsets' lenses are from about 55 to 70 mm apart. Display Zoom can make the picture about 20% too big */
export const LENSES_MM = { least: 45, most: 80, step: 1 };
export const PICTURE_PERCENT = { least: 70, most: 130, step: 2 };

export const KIND_LABELS: Record<Screening, string> = {
  "180 LR": "180° 3D",
  "360 TB": "360° 3D",
  "360 Mono": "360°",
  Screen: "Big screen",
};

const KIND_ICONS: Record<Screening, IconName> = {
  "180 LR": "half3d",
  "360 TB": "sphere3d",
  "360 Mono": "sphere",
  Screen: "screen",
};

export const WIDTH = 1280;
export const HEIGHT = 976;
/** How wide it looks */
export const DEGREES_WIDE = 60;
/** Below the tiles, for the timeline and the close button. There's as much above them, as the menu opens on its middle */
const EDGE = 232;
const GAP = 16;
const TILE_WIDTH = 236;
const TILE_HEIGHT = 190;
/** Between the rows, where nothing happens, so there's room for the time or a title. It's what's looked at as the menu opens */
export const MIDDLE: Box = {
  x: 0,
  y: EDGE + GAP + TILE_HEIGHT,
  width: WIDTH,
  height: HEIGHT - 2 * (EDGE + GAP + TILE_HEIGHT),
};
export const TIMELINE: Box = { x: (WIDTH - 860) / 2, y: HEIGHT - 202, width: 860, height: 28 };
/** The timeline is easier to look at than its line is high */
const TIMELINE_REACH = 45;

/** Rows of the queue, between the ways out of its page, and how wide the buttons at its sides are */
const QUEUE = { top: EDGE + GAP, side: 170, high: 86, gap: 12 };

type Item = Omit<Tile, keyof Box> | undefined;

/** Each row is centred, however many tiles it turns out to have. They get narrower if they have to, to fit */
function row(items: Item[], y: number): Tile[] {
  const shown = items.filter((item) => item !== undefined);
  const width = Math.min(TILE_WIDTH, (WIDTH - GAP) / shown.length - GAP);
  const left = (WIDTH - shown.length * (width + GAP) + GAP) / 2;
  return shown.map((item, i) => ({
    ...item,
    x: left + i * (width + GAP),
    y,
    width,
    height: TILE_HEIGHT,
  }));
}

const place = (top: Item[], bottom: Item[]): Tile[] => [
  ...row(top, EDGE + GAP),
  ...row(bottom, HEIGHT - EDGE - GAP - TILE_HEIGHT),
];

const LEAVING = { x: WIDTH / 2 - 220, width: 440, height: 100, leaves: true };
const LOWEST = HEIGHT - 108;
/** Where each page is opened from */
const BACK_TO: Partial<Record<Page, Page>> = {
  more: "main",
  timeline: "main",
  kind: "more",
  display: "more",
  queue: "more",
};

/** "timeline" has nothing else, so the video can be seen while going through it */
export const hasTimeline = (page: Page): boolean => page === "main" || page === "timeline" || isAside(page);

/** Whether the video's still what's being watched, so that flicks and nods do what they do without a menu */
export const isAside = (page: Page | undefined): boolean => page === "skipped" || page === "kept";

export function titleOf(page: Page): string | undefined {
  if (page === "unsure") return "Couldn't recognise the type. What is it?";
  return page === "kind" ? "What type of video is it?" : undefined;
}

/** What's on each page. Fast / rewind has a button of its own for leaving, and the rest can be closed */
export function tilesFor(page: Page, status: Status): Tile[] {
  const choices = choicesFor(page, status);
  if (page === "wind" || page === "skipped") return choices;
  const to = BACK_TO[page];
  const back: Tile[] = to
    ? [{ ...LEAVING, y: EDGE - 120, label: "Back", icon: "back", action: { do: "open", page: to } }]
    : [];
  const close: Tile = {
    ...LEAVING,
    y: hasTimeline(page) ? LOWEST : HEIGHT - EDGE + 20,
    label: page === "kept" ? "Hide timeline" : "Close menu",
    icon: "close",
    action: { do: "close" },
  };
  if (page !== "timeline") return [...back, ...choices, close];
  // Side by side, out of the way of the video
  const aside = (LEAVING.width + GAP) / 2;
  return [...back.map((tile) => ({ ...tile, x: tile.x - aside, y: LOWEST })), { ...close, x: close.x + aside }];
}

function choicesFor(page: Page, status: Status): Tile[] {
  const { screening } = status;
  if (page === "main") {
    const marker = (direction: 1 | -1, there: boolean): Item =>
      status.hasMarkers
        ? {
            label: direction === 1 ? "Next marker" : "Previous marker",
            icon: direction === 1 ? ["marker", "after"] : ["before", "marker"],
            action: { do: "marker", direction },
            repeats: true,
            disabled: !there,
          }
        : undefined;
    return place(
      [
        marker(-1, status.previousMarker),
        status.hasPrevious ? { label: "Previous", icon: "previous", action: { do: "previous" } } : undefined,
        status.paused
          ? { label: "Play", icon: "play", action: { do: "pause" } }
          : { label: "Pause", icon: "pause", action: { do: "pause" } },
        status.hasNext ? { label: "Next", icon: "next", action: { do: "next" } } : undefined,
        marker(1, status.nextMarker),
      ],
      [
        { label: "Exit VR", icon: "exit", action: { do: "exit" } },
        { label: "Fast / rewind", icon: ["rewind", "forward"], action: { do: "wind" } },
        { label: "Recentre", icon: "recentre", action: { do: "recentre" } },
        status.muted
          ? { label: "Unmute", icon: "muted", action: { do: "mute" } }
          : { label: "Mute", icon: "sound", action: { do: "mute" } },
        { label: "More", icon: "more", action: { do: "open", page: "more" } },
      ],
    );
  }
  if (page === "more") {
    const flat = screening === "Screen";
    return place(
      [
        flat ? { label: "Smaller screen", icon: "minus", action: { do: "smaller" }, repeats: true } : undefined,
        flat ? { label: "Bigger screen", icon: "plus", action: { do: "bigger" }, repeats: true } : undefined,
        { label: "Display settings", icon: "sliders", action: { do: "open", page: "display" } },
      ],
      [
        status.hasQueue ? { label: "Queue", icon: "list", action: { do: "open", page: "queue" } } : undefined,
        { label: "Video type", icon: "kind", action: { do: "open", page: "kind" } },
        { label: status.addedO ? "Remove from O count" : "Add to O count", icon: "o", action: { do: "o" } },
      ],
    );
  }
  if (page === "queue") {
    const { items = [], earlier = false, later = false } = status.queue ?? {};
    const { top, side, high, gap } = QUEUE;
    const turn = (direction: 1 | -1, there: boolean): Tile => ({
      label: direction === 1 ? "Later" : "Earlier",
      icon: direction === 1 ? "after" : "before",
      action: { do: "queue", direction },
      repeats: true,
      disabled: !there,
      x: direction === 1 ? WIDTH - GAP - side : GAP,
      y: top,
      width: side,
      height: SHOWN * (high + gap) - gap,
    });
    const rows = items.map(
      ({ number, title, picture, current }, i): Tile => ({
        label: `${number}. ${title}`,
        picture,
        row: true,
        selected: current,
        action: { do: "queued", number },
        x: 2 * GAP + side,
        y: top + i * (high + gap),
        width: WIDTH - 2 * (2 * GAP + side),
        height: high,
      }),
    );
    return earlier || later ? [turn(-1, earlier), ...rows, turn(1, later)] : rows;
  }
  if (page === "display") {
    const { lensesMm, picturePercent } = status.fit ?? { lensesMm: 64, picturePercent: 100 };
    const lenses = (label: string, icon: IconName, by: number, disabled: boolean): Item => ({
      ...{ label, icon, disabled, repeats: true },
      action: { do: "lenses", by },
    });
    const picture = (label: string, icon: IconName, by: number, disabled: boolean): Item => ({
      ...{ label, icon, disabled, repeats: true },
      action: { do: "picture", by },
    });
    return place(
      [
        lenses("Lenses closer", "minus", -LENSES_MM.step, lensesMm <= LENSES_MM.least),
        lenses("Lenses further apart", "plus", LENSES_MM.step, lensesMm >= LENSES_MM.most),
      ],
      [
        picture("Smaller picture", "minus", -PICTURE_PERCENT.step, picturePercent <= PICTURE_PERCENT.least),
        {
          label: "Normal picture",
          icon: "reset",
          action: { do: "picture", by: "normal" },
          disabled: picturePercent === 100,
        },
        picture("Bigger picture", "plus", PICTURE_PERCENT.step, picturePercent >= PICTURE_PERCENT.most),
      ],
    );
  }
  if (page === "kind" || page === "unsure") {
    const show = (as: Screening): Item => ({
      label: KIND_LABELS[as],
      icon: KIND_ICONS[as],
      action: { do: "show", as },
      selected: as === screening,
    });
    return place([show("180 LR"), show("360 TB")], [show("360 Mono"), show("Screen")]);
  }
  if (page === "timeline" || isAside(page)) return [];
  const done = { x: WIDTH / 2 - 180, y: HEIGHT - EDGE - GAP - 130, width: 360, height: 130 };
  return [{ ...done, label: "Done", action: { do: "close" } }];
}

const contains = (box: Box, x: number, y: number) =>
  x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height;

export const tileAt = (tiles: Tile[], x: number, y: number) => tiles.find((tile) => contains(tile, x, y));

/** How far along the timeline is being looked at, from 0 to 1 */
export function timelineAt(x: number, y: number): number | undefined {
  const { x: left, y: top, width, height } = TIMELINE;
  if (y < top - TIMELINE_REACH || y > top + height + TIMELINE_REACH || x < left - 30 || x > left + width + 30) {
    return undefined;
  }
  return Math.max(0, Math.min(1, (x - left) / width));
}

/** Counts how long the same thing has been looked at, up to when it's done */
export class Stare<T> {
  private at?: T;
  private since = 0;
  private done = false;
  private holding = false;

  constructor(
    private readonly longMs: number,
    private readonly same: (a: T, b: T) => boolean = (a, b) => a === b,
  ) {}

  /** @returns How much of the time has passed, and whether this is the moment it has */
  look(at: T | undefined, now: number, repeats = false): { progress: number; chosen: boolean } {
    if (this.holding) {
      this.holding = false;
      this.at = at;
      this.done = true;
    }
    if (at === undefined || this.at === undefined || !this.same(this.at, at)) {
      this.at = at;
      this.since = now;
      this.done = false;
      return { progress: 0, chosen: false };
    }
    if (this.done) return { progress: 0, chosen: false };
    const progress = Math.min(1, (now - this.since) / this.longMs);
    if (progress < 1) return { progress, chosen: false };
    this.since = now;
    this.done = !repeats;
    return { progress: 1, chosen: true };
  }

  /** Whatever's looked at next has to be looked away from before it can be chosen */
  hold(): void {
    this.holding = true;
  }
}

export function clock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds || 0));
  const [h, m, s] = [Math.floor(whole / 3600), Math.floor(whole / 60) % 60, whole % 60];
  const pad = (value: number) => String(value).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}
