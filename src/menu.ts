import type { IconName } from "./icons.ts";
import type { Screening } from "./vr-kind.ts";

/** What can be done from the menu */
export type Action =
  | { do: "pause" | "next" | "previous" | "recentre" | "exit" | "marker" | "o" | "mute" | "bigger" | "smaller" }
  | { do: "open"; page: Page }
  | { do: "wind" }
  | { do: "close" }
  | { do: "show"; as: Screening };

/** "unsure" is "kind", when it's the plugin that's asking */
export type Page = "main" | "more" | "kind" | "unsure" | "timeline" | "wind";

export type Box = { x: number; y: number; width: number; height: number };
export type Tile = Box & {
  label: string;
  /** Two go side by side */
  icon?: IconName | readonly [IconName, IconName];
  action: Action;
  /** Whether to do it again for as long as it's looked at */
  repeats?: boolean;
  selected?: boolean;
  /** Closes the menu, so it looks nothing like the others */
  closes?: boolean;
};

/** What the menu shows depends on */
export type Status = {
  paused: boolean;
  muted: boolean;
  hasNext: boolean;
  hasPrevious: boolean;
  hasMarkers: boolean;
  screening?: Screening;
};

export const KIND_LABELS: Record<Screening, string> = {
  "180 LR": "180° 3D",
  "360 TB": "360° 3D",
  "360 Mono": "360°",
  Screen: "Big screen",
};

export const WIDTH = 1024;
export const HEIGHT = 768;
/** Above the tiles, for a title. There's as much below them, for the close button, so the middle stays the middle */
export const EDGE = 128;
const GAP = 16;
const COLUMNS = 4;
const TILE_WIDTH = (WIDTH - GAP * (COLUMNS + 1)) / COLUMNS;
const TILE_HEIGHT = 190;
/** Between the rows, where nothing happens. It's what the viewer's looking at when the menu opens */
export const MIDDLE: Box = {
  x: 0,
  y: EDGE + GAP + TILE_HEIGHT,
  width: WIDTH,
  height: HEIGHT - 2 * (EDGE + GAP + TILE_HEIGHT),
};
export const TIMELINE: Box = { x: 72, y: EDGE + 270, width: WIDTH - 144, height: 28 };
/** The timeline is easier to look at than its line is high */
const TIMELINE_REACH = 45;

type Item = Omit<Tile, keyof Box> | undefined;

/** Each row is centred, however many tiles it turns out to have */
function row(items: Item[], y: number): Tile[] {
  const shown = items.filter((item) => item !== undefined);
  const left = (WIDTH - shown.length * (TILE_WIDTH + GAP) + GAP) / 2;
  return shown.map((item, i) => ({
    ...item,
    x: left + i * (TILE_WIDTH + GAP),
    y,
    width: TILE_WIDTH,
    height: TILE_HEIGHT,
  }));
}

const place = (top: Item[], bottom: Item[]): Tile[] => [
  ...row(top, EDGE + GAP),
  ...row(bottom, HEIGHT - EDGE - GAP - TILE_HEIGHT),
];

const back = (page: Page): Item => ({ label: "Back", icon: "back", action: { do: "open", page } });

const CLOSE: Tile = {
  x: WIDTH / 2 - 220,
  y: HEIGHT - 108,
  width: 440,
  height: 100,
  label: "Close menu",
  icon: "close",
  action: { do: "close" },
  closes: true,
};

export function titleOf(page: Page): string | undefined {
  if (page === "unsure") return "Couldn't recognise the type. What is it?";
  return page === "kind" ? "What type of video is it?" : undefined;
}

/** What's on each page. Fast / rewind has a button of its own for leaving, and the rest can be closed */
export function tilesFor(page: Page, status: Status): Tile[] {
  return page === "wind" ? choicesFor(page, status) : [...choicesFor(page, status), CLOSE];
}

function choicesFor(page: Page, status: Status): Tile[] {
  const { screening } = status;
  if (page === "main") {
    return place(
      [
        status.hasPrevious ? { label: "Previous", icon: "previous", action: { do: "previous" } } : undefined,
        status.paused
          ? { label: "Play", icon: "play", action: { do: "pause" } }
          : { label: "Pause", icon: "pause", action: { do: "pause" } },
        { label: "Timeline", icon: "timeline", action: { do: "open", page: "timeline" } },
        status.hasNext ? { label: "Next", icon: "next", action: { do: "next" } } : undefined,
      ],
      [
        { label: "Video type", icon: "kind", action: { do: "open", page: "kind" } },
        { label: "Recentre", icon: "recentre", action: { do: "recentre" } },
        { label: "Fast / rewind", icon: ["rewind", "forward"], action: { do: "wind" } },
        { label: "More", icon: "more", action: { do: "open", page: "more" } },
      ],
    );
  }
  if (page === "more") {
    const flat = screening === "Screen";
    return place(
      [
        flat ? { label: "Smaller", icon: "minus", action: { do: "smaller" }, repeats: true } : undefined,
        flat ? { label: "Bigger", icon: "plus", action: { do: "bigger" }, repeats: true } : undefined,
        status.hasMarkers
          ? { label: "Next marker", icon: "marker", action: { do: "marker" }, repeats: true }
          : undefined,
        { label: "Add to O count", icon: "o", action: { do: "o" } },
      ],
      [
        back("main"),
        status.muted
          ? { label: "Unmute", icon: "muted", action: { do: "mute" } }
          : { label: "Mute", icon: "sound", action: { do: "mute" } },
        { label: "Exit VR", icon: "exit", action: { do: "exit" } },
      ],
    );
  }
  if (page === "kind" || page === "unsure") {
    const show = (as: Screening): Item => ({
      label: KIND_LABELS[as],
      icon: as === "Screen" ? "screen" : "kind",
      action: { do: "show", as },
      selected: as === screening,
    });
    return place(
      [show("180 LR"), show("360 TB"), show("360 Mono"), show("Screen")],
      [page === "kind" ? back("main") : undefined],
    );
  }
  const wide = { x: WIDTH / 2 - 180, y: HEIGHT - EDGE - GAP - 130, width: 360, height: 130 };
  if (page === "timeline") return [{ ...wide, label: "Back", action: { do: "open", page: "main" } }];
  return [{ ...wide, label: "Done", action: { do: "close" } }];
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
