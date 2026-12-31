import type { IconName } from "./icons.ts";
import type { Screening } from "./vr-kind.ts";

/** What can be done from the menu */
export type Action =
  | { do: "pause" | "next" | "previous" | "recentre" | "exit" | "marker" | "o" | "mute" | "bigger" | "smaller" }
  | { do: "open"; page: Page }
  | { do: "wind" }
  | { do: "close" }
  | { do: "show"; as: Screening };

export type Page = "main" | "more" | "kind" | "timeline" | "wind";

export type Box = { x: number; y: number; width: number; height: number };
export type Tile = Box & {
  label: string;
  icon?: IconName;
  action: Action;
  /** Whether to do it again for as long as it's looked at */
  repeats?: boolean;
  selected?: boolean;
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

export const WIDTH = 1024;
export const HEIGHT = 512;
const GAP = 16;
const COLUMNS = 4;
const TILE_WIDTH = (WIDTH - GAP * (COLUMNS + 1)) / COLUMNS;
const TILE_HEIGHT = 190;
/** Between the rows, where nothing happens. It's what the viewer's looking at when the menu opens */
export const MIDDLE: Box = { x: 0, y: GAP + TILE_HEIGHT, width: WIDTH, height: HEIGHT - 2 * (GAP + TILE_HEIGHT) };
export const TIMELINE: Box = { x: 72, y: 270, width: WIDTH - 144, height: 28 };
/** The timeline is easier to look at than its line is high */
const TIMELINE_REACH = 45;

type Item = Omit<Tile, keyof Box> | undefined;

const place = (items: Item[]): Tile[] =>
  items.flatMap((item, i) => {
    const x = GAP + (i % COLUMNS) * (TILE_WIDTH + GAP);
    const y = i < COLUMNS ? GAP : HEIGHT - GAP - TILE_HEIGHT;
    return item ? [{ ...item, x, y, width: TILE_WIDTH, height: TILE_HEIGHT }] : [];
  });

const back = (page: Page): Item => ({ label: "Back", icon: "back", action: { do: "open", page } });

export function tilesFor(page: Page, status: Status): Tile[] {
  const { screening } = status;
  if (page === "main") {
    return place([
      status.hasPrevious ? { label: "Previous", icon: "previous", action: { do: "previous" } } : undefined,
      status.paused
        ? { label: "Play", icon: "play", action: { do: "pause" } }
        : { label: "Pause", icon: "pause", action: { do: "pause" } },
      { label: "Timeline", icon: "timeline", action: { do: "open", page: "timeline" } },
      status.hasNext ? { label: "Next", icon: "next", action: { do: "next" } } : undefined,
      { label: "Fast / rewind", icon: "wind", action: { do: "wind" } },
      { label: "Recentre", icon: "recentre", action: { do: "recentre" } },
      { label: "More", icon: "more", action: { do: "open", page: "more" } },
      { label: "Exit VR", icon: "exit", action: { do: "exit" } },
    ]);
  }
  if (page === "more") {
    const flat = screening === "Screen";
    return place([
      flat ? { label: "Smaller", icon: "minus", action: { do: "smaller" }, repeats: true } : undefined,
      flat ? { label: "Bigger", icon: "plus", action: { do: "bigger" }, repeats: true } : undefined,
      { label: "Video type", icon: "kind", action: { do: "open", page: "kind" } },
      status.hasMarkers ? { label: "Next marker", icon: "marker", action: { do: "marker" }, repeats: true } : undefined,
      back("main"),
      status.muted
        ? { label: "Unmute", icon: "muted", action: { do: "mute" } }
        : { label: "Mute", icon: "sound", action: { do: "mute" } },
      { label: "Add to O count", icon: "o", action: { do: "o" } },
    ]);
  }
  if (page === "kind") {
    const show = (as: Screening, label: string): Item => ({
      label,
      icon: as === "Screen" ? "screen" : "kind",
      action: { do: "show", as },
      selected: as === screening,
    });
    return place([
      show("180 LR", "180° 3D"),
      show("360 TB", "360° 3D"),
      show("360 Mono", "360°"),
      show("Screen", "Big screen"),
      back("more"),
    ]);
  }
  const wide = { x: WIDTH / 2 - 180, y: HEIGHT - GAP - 130, width: 360, height: 130 };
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
