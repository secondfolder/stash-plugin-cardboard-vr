import type { Found, Show, Sort, Wanted } from "./browse.ts";
import type { Because, Guess } from "./guess-kind.ts";
import type { IconName } from "./icons.ts";
import type { Quality } from "./lighter-stream.ts";
import type { Queued } from "./queue.ts";
import { type RatingSystem, ratingWords, stepped, USUAL_SYSTEM } from "./rating.ts";
import type { Kind, SavedFilter } from "./saved-filters.ts";
import type { Headset } from "./viewers.ts";
import { type Layout, partsOf, type Screening, type Shape, screeningOf } from "./vr-kind.ts";

/** What can be done from the menu */
export type Action =
  | { do: "pause" | "next" | "previous" | "recentre" | "exit" | "o" | "mute" | "drift" | "restart" | "keepPlace" }
  /** In or out, or back to normal */
  | { do: "zoom"; by: 1 | -1 | "normal" }
  | { do: "open"; page: Page }
  | { do: "marker"; direction: 1 | -1 }
  /** By so many mm */
  | { do: "lenses"; by: number }
  /** To the other kind of headset */
  | { do: "headset" }
  /** By so many percent, or back to what it was */
  | { do: "picture"; by: number | "normal" }
  | { do: "wind" }
  /** The one with this number */
  | { do: "queued"; number: number }
  /** From the marker that's playing to all of its video */
  | { do: "whole" }
  /** The video or marker with this id */
  | { do: "watch"; id: string }
  /** What to browse */
  | { do: "kind"; kind: Kind }
  | { do: "find"; show: Show }
  | { do: "only"; the: "unwatched" | "favourites" }
  | { do: "sort"; by: Sort }
  /** One of Stash's own filters, or without one to use none */
  | { do: "saved"; filter?: SavedFilter }
  /** By the address of its stream */
  | { do: "quality"; src: string }
  /** From 0 to 100, or without one to have none */
  | { do: "rate"; rating?: number }
  | { do: "close" }
  | { do: "show"; as: Screening };

/**
 * "unsure" is "kind", when it's the plugin that's asking, and "moreKinds" has the types that aren't on it. "skipped" is the timeline for a moment after skipping, and "kept"
 * is the same once it's been looked at, when it stays. "stuck" offers the start over the video, without the menu
 */
export type Page =
  | "main"
  | "more"
  | "display"
  | "quality"
  | "rate"
  | "queue"
  | "browse"
  | "filter"
  | "saved"
  | "kind"
  | "moreKinds"
  | "unsure"
  | "timeline"
  | "wind"
  | "skipped"
  | "kept"
  | "stuck";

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
  /** What to show instead if Stash hasn't made that */
  instead?: string;
  row?: boolean;
  /** A row with no picture, and room for its words instead */
  plain?: boolean;
  /** Its picture fills it instead, with its words below that */
  card?: boolean;
  /** What its picture is of, if that's the video that's playing */
  preview?: Preview;
  /** Whether the picture's of a VR video */
  vr?: boolean;
  /** In the corner of its picture */
  corner?: string;
  /** Along the bottom of its picture */
  caption?: string;
  /** Which end it is of a group of buttons that are joined together, to choose one from */
  joined?: "top" | "bottom";
  /** The part of the menu that it's scrolled through, and can't be seen outside of */
  within?: Box;
  /** It's one of a row of stars, and nothing else. This is how much of it is filled in, from 0 to 1 */
  star?: number;
  /** For getting out of the page, so it looks nothing like the others */
  leaves?: boolean;
};

/** The video as it is, or what an eye would see of it */
export type Preview = "original" | Screening;

/** What the menu shows depends on */
export type Status = {
  paused: boolean;
  /** Whether the button for playing has to be looked away from first, having just been the one for pausing */
  playWaits?: boolean;
  /** Whether it's been taking so long to get to a part of the video that the start is offered instead */
  stuck?: boolean;
  /** Whether Stash could convert it instead, to go on from there */
  canKeepPlace?: boolean;
  muted: boolean;
  /** Whether the queue goes on from here, either way */
  hasNext: boolean;
  hasPrevious: boolean;
  hasMarkers: boolean;
  /** Whether it's markers that are being played, and not whole videos */
  playsMarkers?: boolean;
  /** Whether there's one further on, and further back */
  nextMarker: boolean;
  previousMarker: boolean;
  /** Whether the O count has been added to from here */
  addedO: boolean;
  /** From 0 to 100, if it has one, and how Stash shows them */
  rating?: number;
  ratingSystem?: RatingSystem;
  screening?: Screening;
  /** What the video seems to be, and why */
  detected?: Guess;
  /** How the picture's lined up with the lenses */
  fit?: Fit;
  /** How far the video's zoomed in, where 1 is normal, and how far it can be */
  zoom?: { now: number; least: number; most: number };
  hasQueue?: boolean;
  /** On a page of ours there's only the video, and nothing to go back to */
  cantExit?: boolean;
  /** Without knowing where the head is, there's nothing to recentre */
  noMotion?: boolean;
  /** Whether what's looked at for a while comes round to the front */
  drifts?: boolean;
  /** The ways there are to play the video */
  qualities?: Quality[];
  /** What's on the queue's page */
  queue?: { items: Queued[]; offset: number };
  /** Whether it's videos or markers that are being browsed */
  kind?: Kind;
  /** What's on the page for choosing from all of them, from the one at a place in them. Some may still be loading */
  browse?: { items: (Found | undefined)[]; from: number; offset: number; current?: string };
  /** What's on the page of Stash's own filters */
  saved?: { filters: SavedFilter[]; offset: number };
  /** What those are chosen by, and whether there's any telling which are VR */
  wanted?: Wanted;
  hasVrTag?: boolean;
};

export type Fit = { lensesMm: number; picturePercent: number; headset?: Headset };

/** Headsets' lenses are from about 55 to 70 mm apart. Display Zoom can make the picture about 20% too big */
export const LENSES_MM = { least: 45, most: 80, step: 1 };
export const PICTURE_PERCENT = { least: 70, most: 130, step: 2 };

const SHAPES: Record<Shape, string> = {
  "150": "150°",
  "180": "180°",
  Fisheye180: "Fisheye 180°",
  Fisheye190: "Fisheye 190°",
  Fisheye200: "Fisheye 200°",
  Fisheye220: "Fisheye 220°",
  "360": "360°",
  Screen: "Big screen",
};
const LAYOUTS: Record<Layout, string> = { Mono: "Same for both", LR: "Side by side", TB: "Top and bottom" };

export function labelOf(screening: Screening): string {
  const { shape, layout } = partsOf(screening);
  return SHAPES[shape] + (layout === "Mono" ? "" : " 3D");
}

/** What's playing now, out of the ways there are */
export function qualityWords(qualities: Quality[], original: string | undefined): string | undefined {
  const now = qualities.find(({ isNow }) => isNow);
  if (!now) return undefined;
  if (!now.isConverted) return `Playing the original file${original ? `, ${original}` : ""}`;
  return `Your server is converting this video ${now.size ? `to ${now.size}` : "at its original size"}`;
}

/** What the video seems to be, with the reason for each part of that */
export function reasonsFor({ screening, ...because }: Guess): { title: string; lines: string[] } {
  const { shape, layout } = partsOf(screening);
  const line = (what: string, { reason, against }: Because) => `${what}: ${reason}${against ? `. ${against}` : ""}`;
  const aboutShape = line(SHAPES[shape], because.shape);
  if (shape === "Screen") return { title: `Detected: ${SHAPES[shape]}`, lines: [aboutShape] };
  return {
    title: `Detected: ${SHAPES[shape]}, ${LAYOUTS[layout].toLowerCase()}`,
    lines: [aboutShape, line(LAYOUTS[layout], because.layout)],
  };
}

export const WIDTH = 1280;
export const HEIGHT = 976;
/** How wide it looks. Phones have few pixels for each degree, so words have to be big */
const DEGREES_WIDE = 78;
/** Below the tiles, for the timeline and the close button. There's as much above them, as the menu opens on its middle */
const EDGE = 232;
export const GAP = 16;
/** Where the first row of tiles starts. What the video's waiting for goes just above it */
export const TILES_TOP = EDGE + GAP;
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
/** What's said when it's stuck is where notes are, so the video shows above it, and the button's below that */
export const STUCK_WORDS_Y = 680;
const STUCK_START = { x: WIDTH / 2 - 270, width: 540, height: 110 };
/** One above the other, if there are two */
const STUCK_CHOICE = { x: WIDTH / 2 - 350, width: 700, height: 92 };
/** The timeline is easier to look at than its line is high */
const TIMELINE_REACH = 45;

/** Lists go on up and down for as far as can be seen. The ways out are at the sides, as looking up and down scrolls */
const LIST_HEIGHT = 3000;
export const LIST: Box = { x: 190, y: 0, width: 900, height: LIST_HEIGHT };
const LIST_MIDDLE = LIST_HEIGHT / 2;
const SIDE = { width: 160, height: 160 };
const ROW_HEIGHT = 158;
const ROW_GAP = 12;
/** From one row of the queue to the next */
export const QUEUE_PITCH = ROW_HEIGHT + ROW_GAP;
const PLAIN_HEIGHT = 124;
/** From one of Stash's filters to the next */
export const SAVED_PITCH = PLAIN_HEIGHT + ROW_GAP;
/** How many videos are side by side */
export const ACROSS = 2;
const CARD_WIDTH = (LIST.width - GAP * (ACROSS - 1)) / ACROSS;
/** What's below a card's picture, for its name */
export const CARD_NAME = 48;
const CARD_HEIGHT = Math.round((CARD_WIDTH * 9) / 16) + CARD_NAME;
export const CARD_PITCH = CARD_HEIGHT + GAP;

export type ListPage = "queue" | "browse" | "saved";
export const isList = (page: Page | undefined): page is ListPage =>
  page === "queue" || page === "browse" || page === "saved";

/** Which rows of a list can be seen, from 0, for how far it's been scrolled. At 0, the first is in the middle */
export function rowsSeen(pitch: number, offset: number): { from: number; to: number } {
  const from = Math.floor((offset - LIST_MIDDLE) / pitch);
  return { from: Math.max(0, from), to: Math.ceil((offset + LIST_MIDDLE) / pitch) + 1 };
}
const rowTop = (index: number, pitch: number, height: number, offset: number): number =>
  LIST_MIDDLE - height / 2 + index * pitch - offset;

type Item = Omit<Tile, keyof Box> | undefined;

/** Each row is centred, however many tiles it turns out to have. They get narrower if they have to, to fit */
function row(items: Item[], y: number, height = TILE_HEIGHT): Tile[] {
  const shown = items.filter((item) => item !== undefined);
  const width = Math.min(TILE_WIDTH, (WIDTH - GAP) / shown.length - GAP);
  const left = (WIDTH - shown.length * (width + GAP) + GAP) / 2;
  return shown.map((item, i) => ({
    ...item,
    x: left + i * (width + GAP),
    y,
    width,
    height,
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
  moreKinds: "kind",
  display: "more",
  quality: "more",
  rate: "more",
  queue: "more",
  browse: "more",
  filter: "browse",
  saved: "browse",
};

/** "timeline" has nothing else unless it's stuck, so the video can be seen while going through it */
export const hasTimeline = (page: Page): boolean => page === "main" || page === "timeline" || isAfterSkip(page);

/** The timeline that's there by itself after skipping */
export const isAfterSkip = (page: Page | undefined): boolean => page === "skipped" || page === "kept";

/** Whether the video's still what's being watched, so that flicks and nods do what they do without a menu */
export const isAside = (page: Page | undefined): boolean => isAfterSkip(page) || page === "stuck";

/** What's on each page. Fast / rewind has a button of its own for leaving, and the rest can be closed */
export function tilesFor(page: Page, status: Status): Tile[] {
  const choices = choicesFor(page, status);
  if (page === "wind" || page === "skipped" || page === "stuck") return choices;
  if (isList(page)) return [...choices, ...besideList(page, status)];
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
  if (page !== "timeline" && !isKinds(page)) return [...back, ...choices, close];
  // Side by side, out of the way of the video or the pictures. Those are on a page whose pixels look smaller
  const scale = isKinds(page) ? 1.2 : 1;
  const [width, height] = [LEAVING.width * scale, LEAVING.height * scale];
  const more: Tile[] =
    page === "kind" || page === "unsure"
      ? [{ ...LEAVING, y: 0, label: "More types", icon: "more", action: { do: "open", page: "moreKinds" } }]
      : [];
  const leaving = [...back, ...more, close];
  const left = (sizeOf(page).width - leaving.length * (width + GAP) + GAP) / 2;
  const y = isKinds(page) ? KINDS.leaving : LOWEST;
  return [...choices, ...leaving.map((tile, i) => ({ ...tile, x: left + i * (width + GAP), y, width, height }))];
}

/** The ways out of a list's page, and what else there is to do there */
function besideList(page: ListPage, { wanted, kind = "scenes" }: Status): Tile[] {
  const middle = LIST.y + LIST.height / 2;
  const left = { ...SIDE, x: (LIST.x - SIDE.width) / 2 };
  const right = { ...left, x: WIDTH - left.x - SIDE.width };
  const back: Tile = {
    ...left,
    y: middle - SIDE.height / 2,
    label: "Back",
    icon: "back",
    action: { do: "open", page: BACK_TO[page] ?? "more" },
    leaves: true,
  };
  const close: Tile = { ...right, y: back.y, label: "Close", icon: "close", action: { do: "close" }, leaves: true };
  if (page !== "browse") return [back, close];
  const apart = SIDE.height + 2 * GAP;
  const filter: Tile = {
    ...left,
    y: back.y,
    label: "Filter & sort",
    icon: "filter",
    action: { do: "open", page: "filter" },
  };
  const saved: Tile = {
    ...left,
    y: back.y + apart,
    label: wanted?.saved?.name ?? "Saved filters",
    icon: "list",
    selected: !!wanted?.saved,
    action: { do: "open", page: "saved" },
  };
  const choice = { ...right, height: 110 };
  const kinds = (["scenes", "markers"] as const).map(
    (each, i): Tile => ({
      ...choice,
      y: back.y - 2 * GAP - (2 - i) * choice.height,
      label: each === "scenes" ? "Scenes" : "Markers",
      joined: i ? "bottom" : "top",
      selected: each === kind,
      action: { do: "kind", kind: each },
    }),
  );
  return [{ ...back, y: back.y - apart }, filter, saved, ...kinds, close];
}

const SHOWS: Record<Show, string> = { vr: "VR videos", flat: "Non-VR videos", all: "All videos" };
/** Each way round */
const SORTS: Record<Sort, [string, string]> = {
  saved: ["As saved", "As saved, reversed"],
  added: ["Newest", "Oldest"],
  random: ["Random", "Random"],
  rating: ["Highest rated", "Lowest rated"],
  plays: ["Most played", "Least played"],
  title: ["A to Z", "Z to A"],
};
/** Those that Stash has for markers too */
export const MARKER_SORTS: readonly Sort[] = ["saved", "added", "random", "title"];
const FILTER = { top: EDGE, heading: 46, height: 104, gap: 16 };
const filterRow = (i: number) => FILTER.top + i * (FILTER.heading + FILTER.height + FILTER.gap);

/** Above rows of tiles, in the middle of the menu's width */
export function headingsOf(page: Page): { words: string; y: number }[] {
  if (isKinds(page)) {
    const question =
      page === "unsure"
        ? "Couldn't recognise the type. Look at the name of the right one"
        : "Look at the name of the one that looks right";
    return [
      { words: question, y: KINDS.shapes - 50 },
      { words: "What each eye sees", y: KINDS.layouts - 50 },
    ];
  }
  return page === "filter"
    ? ["Show", "Sort by", "Only"].map((words, i) => ({ words, y: filterRow(i) + FILTER.heading / 2 }))
    : [];
}

/** The order they go in, as an object's keys that are numbers would come first */
const ORDER: Shape[] = ["150", "180", "Fisheye180", "Fisheye190", "Fisheye200", "Fisheye220", "360", "Screen"];
/** As many as go side by side. The rest are on a page of their own */
const USUAL: Shape[] = ["180", "Fisheye190", "360", "Screen"];

/** Which shapes to show first. Any that matter here take the place of the one they're most like, so they're never hidden */
function shapesFirst(matter: Shape[]): Shape[] {
  const shown = new Set(USUAL);
  for (const shape of matter) {
    if (shown.has(shape)) continue;
    const alike: Shape[] = shape === "150" ? ["180", "Fisheye190"] : ["Fisheye190", "180"];
    const instead = [...alike, "360" as const].find((each) => shown.has(each) && !matter.includes(each));
    if (instead) shown.delete(instead);
    shown.add(shape);
  }
  return ORDER.filter((shape) => shown.has(shape));
}

const KINDS = { original: 6, shapes: 510, layouts: 1014, leaving: 1440, height: 1566, width: 524, picture: 294 };
/** How high the name under a preview is */
const PREVIEW_NAME = 110;

/**
 * What to stare at to choose a tile. What's there to be looked at or read can be for as long as it takes, so it's only
 * part of it: a preview's name, and the play button on a list's videos
 */
export function stareBoxOf({ preview, row: isRow, card, x, y, width, height }: Tile): Box {
  if (preview) return { x, y: y + height - PREVIEW_NAME, width, height: PREVIEW_NAME };
  // At the end furthest from its picture
  if (isRow) return { x: x + width - 136, y: y + 14, width: 120, height: height - 28 };
  // In a corner of its picture, as far as it can be from its name and how long it is
  return card ? { x: x + 18, y: y + 18, width: 120, height: 96 } : { x, y, width, height };
}

/** Beside the video as it is, for what it seems to be */
export const REASONS: Box = {
  x: KINDS.width + 2 * GAP,
  y: KINDS.original,
  width: 3 * (KINDS.width + GAP) - GAP,
  height: KINDS.picture + PREVIEW_NAME + 6,
};

/** How big a page is, and how wide it looks if it curves around the viewer. Lists are flat, to keep their rows straight. Previews need more room, and the head turned a little */
export const sizeOf = (page: Page): { width: number; height: number; degrees: number; flat?: boolean } =>
  isKinds(page)
    ? { width: 4 * (KINDS.width + GAP) + GAP, height: KINDS.height, degrees: 102 }
    : { width: WIDTH, height: isList(page) ? LIST_HEIGHT : HEIGHT, degrees: DEGREES_WIDE, flat: isList(page) };

/** Whether it's for choosing the type of video */
export const isKinds = (page: Page | undefined): boolean =>
  page === "kind" || page === "moreKinds" || page === "unsure";

/** The video as it is, what it'd look like in each shape, and then with each way of there being a picture for each eye */
function kindTiles(page: Page, now: Screening, detected: Guess | undefined): Tile[] {
  const { shape, layout } = partsOf(now);
  const seems = detected && partsOf(detected.screening);
  const first = shapesFirst(seems ? [shape, seems.shape] : [shape]);
  const shapes = page === "moreKinds" ? ORDER.filter((each) => !first.includes(each)) : first;
  const original = { label: "Unchanged", disabled: true, action: { do: "show", as: now }, card: true } as const;
  const box = (i: number, across: number, y: number): Box => {
    const { width, picture } = KINDS;
    const left = (sizeOf("kind").width - across * (width + GAP) + GAP) / 2;
    return { x: left + i * (width + GAP), y, width, height: picture + PREVIEW_NAME + 6 };
  };
  const show = (as: Screening, label: string, selected: boolean, isDetected: boolean) => {
    const corner = isDetected ? "Detected" : undefined;
    return { label, selected, corner, action: { do: "show", as }, card: true, preview: as } as const;
  };
  return [
    { ...box(0, 1, KINDS.original), ...(detected && { x: GAP }), ...original, preview: "original" },
    ...shapes.map((each, i) => {
      // Few films that aren't VR are 3D
      const as = screeningOf(each, each === "Screen" && shape !== "Screen" ? "Mono" : layout);
      return {
        ...box(i, shapes.length, KINDS.shapes),
        ...show(as, SHAPES[each], each === shape, each === seems?.shape),
      };
    }),
    ...(Object.keys(LAYOUTS) as Layout[]).map((each, i, { length }) => ({
      ...box(i, length, KINDS.layouts),
      // There's no telling how a big screen's laid out, as it's only what's left
      ...show(
        screeningOf(shape, each),
        LAYOUTS[each],
        each === layout,
        seems?.shape !== "Screen" && each === seems?.layout,
      ),
    })),
  ];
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
        status.hasQueue
          ? { label: "Previous", icon: "previous", action: { do: "previous" }, disabled: !status.hasPrevious }
          : undefined,
        status.paused
          ? {
              label: status.playWaits ? "Look away, then back, to play" : "Play",
              icon: "play",
              action: { do: "pause" },
            }
          : { label: "Pause", icon: "pause", action: { do: "pause" } },
        status.hasQueue
          ? { label: "Next", icon: "next", action: { do: "next" }, disabled: !status.hasNext }
          : undefined,
        status.playsMarkers ? { label: "Watch the whole video", icon: "whole", action: { do: "whole" } } : undefined,
        marker(1, status.nextMarker),
      ],
      [
        status.cantExit ? undefined : { label: "Exit VR", icon: "exit", action: { do: "exit" } },
        // Winding's no use then, as each part of the video would take as long to get to
        status.stuck
          ? { label: "Play from the start", icon: "reset", action: { do: "restart" } }
          : { label: "Fast / rewind", icon: ["rewind", "forward"], action: { do: "wind" } },
        status.noMotion ? undefined : { label: "Recentre", icon: "recentre", action: { do: "recentre" } },
        status.muted
          ? { label: "Unmute", icon: "muted", action: { do: "mute" } }
          : { label: "Mute", icon: "sound", action: { do: "mute" } },
        { label: "More", icon: "more", action: { do: "open", page: "more" } },
      ],
    );
  }
  if (page === "more") {
    const { now, least, most } = status.zoom ?? { now: 1, least: 1, most: 1 };
    return place(
      [
        { label: "Browse", icon: "browse", action: { do: "open", page: "browse" } },
        { label: "Zoom out", icon: "minus", action: { do: "zoom", by: -1 }, repeats: true, disabled: now <= least },
        { label: "Normal size", icon: "reset", action: { do: "zoom", by: "normal" }, disabled: now === 1 },
        { label: "Zoom in", icon: "plus", action: { do: "zoom", by: 1 }, repeats: true, disabled: now >= most },
        { label: "Display settings", icon: "sliders", action: { do: "open", page: "display" } },
      ],
      [
        status.hasQueue ? { label: "Queue", icon: "list", action: { do: "open", page: "queue" } } : undefined,
        { label: "Video type", icon: "kind", action: { do: "open", page: "kind" } },
        status.qualities && status.qualities.length > 1
          ? { label: "Quality", icon: "quality", action: { do: "open", page: "quality" } }
          : undefined,
        { label: status.addedO ? "Remove from O count" : "Add to O count", icon: "o", action: { do: "o" } },
        { label: "Rate", icon: "star", action: { do: "open", page: "rate" } },
        status.noMotion
          ? undefined
          : { label: "Centre what I watch", icon: "drift", selected: !!status.drifts, action: { do: "drift" } },
      ],
    );
  }
  if (page === "queue") {
    const { items, offset } = status.queue ?? { items: [], offset: 0 };
    return items.map(
      ({ number, title, picture, instead, current }): Tile => ({
        label: `${number}. ${title}`,
        picture,
        instead,
        row: true,
        selected: current,
        action: { do: "queued", number },
        within: LIST,
        x: LIST.x,
        y: rowTop(number - 1, QUEUE_PITCH, ROW_HEIGHT, offset),
        width: LIST.width,
        height: ROW_HEIGHT,
      }),
    );
  }
  if (page === "browse") {
    const { items, from, offset, current } = status.browse ?? { items: [], from: 0, offset: 0 };
    return items.map((found, i): Tile => {
      const index = from + i;
      return {
        label: found?.title ?? "",
        picture: found?.picture,
        instead: found?.clip?.cover,
        caption: found?.clip?.sceneTitle,
        vr: found?.vr,
        corner: found?.seconds ? clock(found.seconds) : undefined,
        card: true,
        selected: !!found && found.id === current,
        disabled: !found,
        action: { do: "watch", id: found?.id ?? "" },
        within: LIST,
        x: LIST.x + (index % ACROSS) * (CARD_WIDTH + GAP),
        y: rowTop(Math.floor(index / ACROSS), CARD_PITCH, CARD_HEIGHT, offset),
        width: CARD_WIDTH,
        height: CARD_HEIGHT,
      };
    });
  }
  if (page === "saved") {
    const { filters, offset } = status.saved ?? { filters: [], offset: 0 };
    const all = filters.length ? [undefined, ...filters] : [];
    return all.map(
      (filter, i): Tile => ({
        label: filter?.name ?? "No saved filter",
        icon: filter ? "filter" : "close",
        row: true,
        plain: true,
        selected: filter?.id === status.wanted?.saved?.id,
        action: { do: "saved", filter },
        within: LIST,
        x: LIST.x,
        y: rowTop(i, SAVED_PITCH, PLAIN_HEIGHT, offset),
        width: LIST.width,
        height: PLAIN_HEIGHT,
      }),
    );
  }
  if (page === "filter") {
    const { wanted, hasVrTag = true, kind = "scenes" } = status;
    const sorts = (Object.keys(SORTS) as Sort[]).filter((by) => kind === "scenes" || MARKER_SORTS.includes(by));
    const toggle = (label: string, the: "unwatched" | "favourites"): Item => ({
      label,
      selected: wanted?.[the],
      action: { do: "only", the },
    });
    const rows: Item[][] = [
      (Object.keys(SHOWS) as Show[]).map((show) => ({
        label: SHOWS[show],
        selected: show === (hasVrTag ? wanted?.show : "all"),
        disabled: !hasVrTag && show !== "all",
        action: { do: "find", show },
      })),
      sorts.map(
        (by): Item =>
          by === "saved" && !wanted?.saved
            ? undefined
            : {
                label: SORTS[by][by === wanted?.sort && wanted.reversed ? 1 : 0],
                selected: by === wanted?.sort,
                action: { do: "sort", by },
              },
      ),
      [toggle("Unwatched", "unwatched"), toggle("Favourite performers", "favourites")],
    ];
    return rows.flatMap((items, i) => row(items, filterRow(i) + FILTER.heading, FILTER.height));
  }
  if (page === "display") {
    const { lensesMm, picturePercent, headset }: Fit = status.fit ?? { lensesMm: 64, picturePercent: 100 };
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
        {
          label: headset === "CardboardV1" ? "Headset: 2014 type" : "Headset: 2015 type",
          icon: "headset",
          action: { do: "headset" },
        },
        lenses("Lenses further apart", "plus", LENSES_MM.step, lensesMm >= LENSES_MM.most),
      ],
      [
        picture("Lens fit: smaller", "minus", -PICTURE_PERCENT.step, picturePercent <= PICTURE_PERCENT.least),
        {
          label: "Lens fit: normal",
          icon: "reset",
          action: { do: "picture", by: "normal" },
          disabled: picturePercent === 100,
        },
        picture("Lens fit: bigger", "plus", PICTURE_PERCENT.step, picturePercent >= PICTURE_PERCENT.most),
      ],
    );
  }
  if (page === "quality") {
    const items = (status.qualities ?? []).map(
      ({ stream: { src }, isConverted, size, isNow }): { size?: string; item: Item } => {
        const label = size ?? (isConverted ? "Original size, converted" : "Original file");
        return { size, item: { label, selected: isNow, action: { do: "quality", src } } };
      },
    );
    return place(
      items.filter(({ size }) => !size).map(({ item }) => item),
      items.filter(({ size }) => size).map(({ item }) => item),
    );
  }
  if (page === "rate") {
    const { rating, ratingSystem = USUAL_SYSTEM } = status;
    const { kind, step } = ratingSystem;
    const isStars = kind === "stars";
    const by = (direction: 1 | -1): Item => {
      const to = stepped(rating ?? 0, direction, ratingSystem);
      const size = isStars ? `${step / 20} stars` : `${step / 10}`;
      return {
        label: `${size} ${direction > 0 ? "more" : "less"}`,
        icon: direction > 0 ? "plus" : "minus",
        action: { do: "rate", rating: to },
        disabled: to === rating || (rating === undefined && direction < 0),
      };
    };
    // Stash takes 0 as not having one
    const whole = Array.from({ length: isStars ? 5 : 10 }, (_, i): Item => {
      const each = (i + 1) * (isStars ? 20 : 10);
      const action = { do: "rate", rating: each } as const;
      if (!isStars) return { label: String(each / 10), icon: "star", selected: rating === each, action };
      const star = Math.max(0, Math.min(1, ((rating ?? 0) - each + 20) / 20));
      return { label: ratingWords(each, ratingSystem), star, action };
    });
    const none: Item = { label: "No rating", icon: "close", action: { do: "rate" }, disabled: rating === undefined };
    return place(whole, step < 20 ? [by(-1), none, by(1)] : [none]);
  }
  if (isKinds(page)) return kindTiles(page, screening ?? "180 LR", status.detected);
  if (page === "stuck") return waysOn(status, 772);
  // At the top, as what's looked at on the timeline shows just above that
  if (page === "timeline" || page === "kept") return status.stuck ? waysOn(status, TILES_TOP) : [];
  if (page === "skipped") return [];
  const done = { x: WIDTH / 2 - 180, y: HEIGHT - EDGE - GAP - 130, width: 360, height: 130 };
  return [{ ...done, label: "Done", action: { do: "close" } }];
}

/** What can be done about a video that's stuck */
function waysOn(status: Status, y: number): Tile[] {
  const start = { label: "Play from the start", icon: "reset", action: { do: "restart" }, leaves: true } as const;
  if (!status.canKeepPlace) return [{ ...STUCK_START, y: y + 8, ...start }];
  const keep = {
    label: "Keep my place, lower quality",
    icon: "play",
    action: { do: "keepPlace" },
    leaves: true,
  } as const;
  return [
    { ...STUCK_CHOICE, y, ...start },
    { ...STUCK_CHOICE, y: y + 106, ...keep },
  ];
}

export const contains = (box: Box, x: number, y: number) =>
  x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height;

export const tileAt = (tiles: Tile[], x: number, y: number) =>
  tiles.find((tile) => contains(tile, x, y) && (!tile.within || contains(tile.within, x, y)));

/** How far along the timeline is being looked at, from 0 to 1 */
export function timelineAt(x: number, y: number): number | undefined {
  const { x: left, y: top, width, height } = TIMELINE;
  if (y < top - TIMELINE_REACH || y > top + height + TIMELINE_REACH || x < left - 30 || x > left + width + 30) {
    return undefined;
  }
  return Math.max(0, Math.min(1, (x - left) / width));
}

const STARE_MS = 1000;
/** For what does no harm and is as quick to undo, such as going to another page */
const QUICK_MS = 800;
/** For what would take a while to get back from */
const CAREFUL_MS = 1500;

/** How long it takes to choose something by staring at it */
export function stareMsFor(action: Action): number {
  switch (action.do) {
    case "open":
    case "close":
    case "pause":
    case "mute":
    case "kind":
    case "find":
    case "only":
    case "sort":
      return QUICK_MS;
    case "exit":
    case "restart":
      return CAREFUL_MS;
    default:
      return STARE_MS;
  }
}

/** Nothing shows until something's been looked at for this long, or it'd flicker as the viewer looks past it */
const SHOWS_AFTER_MS = 200;
/** Looking at nothing for less than this is only the head wandering over an edge */
const SLIP_MS = 100;

/** Counts how long the same thing has been looked at, up to when it's done */
export class Stare<T> {
  private at?: T;
  private since = 0;
  private done = false;
  private holding = false;
  private showsAfter = SHOWS_AFTER_MS;
  private progress = 0;
  /** When the viewer looked off it, if that may only be a slip */
  private slippedAt?: number;

  constructor(
    private readonly longMs = STARE_MS,
    private readonly same: (a: T, b: T) => boolean = (a, b) => a === b,
  ) {}

  /** @returns How much of the time to show as having passed, and whether this is the moment it all has */
  look(at: T | undefined, now: number, repeats = false, longMs = this.longMs): { progress: number; chosen: boolean } {
    if (this.holding) {
      this.holding = false;
      this.at = at;
      this.done = true;
      this.progress = 0;
      this.slippedAt = undefined;
    }
    if (this.at !== undefined && at === undefined) this.slippedAt ??= now;
    const slipMs = this.slippedAt === undefined ? 0 : now - this.slippedAt;
    if (at === undefined && this.at !== undefined && slipMs < SLIP_MS)
      return { progress: this.progress, chosen: false };
    this.slippedAt = undefined;
    if (at === undefined || this.at === undefined || slipMs >= SLIP_MS || !this.same(this.at, at)) {
      this.at = at;
      this.since = now;
      this.done = false;
      this.showsAfter = SHOWS_AFTER_MS;
      this.progress = 0;
      return { progress: 0, chosen: false };
    }
    // The time off it doesn't count
    this.since += slipMs;
    if (this.done) return { progress: 0, chosen: false };
    const passed = now - this.since;
    this.progress = Math.max(0, Math.min(1, (passed - this.showsAfter) / (longMs - this.showsAfter)));
    if (passed < longMs) return { progress: this.progress, chosen: false };
    this.since = now;
    this.done = !repeats;
    // The viewer's clearly not just looking past it
    this.showsAfter = 0;
    this.progress = 0;
    return { progress: 1, chosen: true };
  }

  /** What's being stared at, even if the head's just slipped off it */
  get on(): T | undefined {
    return this.at;
  }

  /** Whether what's being looked at has to be looked away from before it can be chosen again */
  get waits(): boolean {
    return this.done;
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
