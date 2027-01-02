import { describe, expect, it } from "vitest";
import { DEFAULT_WANTED } from "../../src/browse.ts";
import {
  CARD_PITCH,
  clock,
  HEIGHT,
  sizeOf,
  LIST,
  type Page,
  qualityWords,
  reasonsFor,
  QUEUE_PITCH,
  rowsSeen,
  Stare,
  stareBoxOf,
  stareMsFor,
  type Status,
  type Tile,
  TIMELINE,
  tileAt,
  tilesFor,
  timelineAt,
  WIDTH,
} from "../../src/menu.ts";
import type { Screening } from "../../src/vr-kind.ts";

const STATUS: Status = {
  paused: false,
  muted: false,
  hasNext: true,
  hasPrevious: true,
  hasMarkers: true,
  nextMarker: true,
  previousMarker: true,
  addedO: false,
  screening: "Screen",
  hasQueue: true,
  qualities: [undefined, undefined, "1080p", "720p", "480p", "240p"].map((size, i) => ({
    ...{ stream: { src: `http://x/${i}` }, isConverted: i > 0, size, isNow: i === 3 },
  })),
  queue: {
    items: [3, 4, 5, 6, 7].map((number) => ({ number, title: `Video ${number}`, current: number === 5 })),
    offset: 2 * QUEUE_PITCH + 30,
  },
  browse: {
    items: [3, 4, 5].map((id) => ({ id: `${id}`, title: `Video ${id}`, seconds: 65, vr: true })),
    from: 2,
    offset: CARD_PITCH + 40,
    current: "4",
  },
  saved: {
    filters: [
      { id: "1", name: "Long ones" },
      { id: "2", name: "New" },
    ],
    offset: 0,
  },
  wanted: { ...DEFAULT_WANTED, sort: "title", reversed: true },
};

describe("the menu", () => {
  it.each<Page>([
    "main",
    "more",
    "display",
    "quality",
    "queue",
    "browse",
    "filter",
    "saved",
    "kind",
    "moreKinds",
    "timeline",
    "wind",
    "kept",
    "stuck",
  ])("keeps the tiles of %s apart, and in view", (page) => {
    // Only what can be seen of them
    const tiles = tilesFor(page, STATUS).map(({ within, ...tile }) => {
      if (!within) return tile;
      const y = Math.max(tile.y, within.y);
      return { ...tile, y, height: Math.min(tile.y + tile.height, within.y + within.height) - y };
    });
    for (const a of tiles) {
      expect(a.x >= 0 && a.y >= 0 && a.x + a.width <= sizeOf(page).width && a.y + a.height <= sizeOf(page).height).toBe(
        true,
      );
      const over = tiles.filter(
        (b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height,
      );
      expect(over).toEqual([a]);
    }
  });

  it("centres every row, whatever's left out of it", () => {
    const without = { hasQueue: false, cantExit: true, hasMarkers: false, screening: "180 LR" } as const;
    for (const page of ["main", "more", "display", "quality", "kind", "moreKinds", "unsure", "filter"] as const) {
      for (const status of [STATUS, { ...STATUS, ...without }]) {
        const all = tilesFor(page, status);
        for (const top of new Set(all.map(({ y }) => y))) {
          const tiles = all.filter(({ y }) => y === top);
          const right = Math.max(...tiles.map(({ x, width }) => x + width));
          expect(Math.min(...tiles.map(({ x }) => x))).toBeCloseTo(sizeOf(page).width - right);
        }
      }
    }
  });

  it("has nothing in the middle, where it's looked at as it opens", () => {
    for (const page of ["main", "more", "display", "quality", "kind", "moreKinds"] as const) {
      const { width, height } = sizeOf(page);
      expect(tileAt(tilesFor(page, STATUS), width / 2, height / 2)).toBeUndefined();
    }
  });

  it("leaves out what can't be done", () => {
    const labels = (page: Page, status: Partial<Status>) =>
      tilesFor(page, { ...STATUS, ...status }).map((t) => t.label);
    expect(labels("main", { hasQueue: false, hasNext: false, hasPrevious: false })).not.toContain("Next");
    expect(labels("main", { cantExit: true })).not.toContain("Exit VR");
    const zoom = (now: number) => {
      const tiles = tilesFor("more", { ...STATUS, zoom: { now, least: 0.7, most: 1.5 } });
      return tiles.filter(({ action, disabled }) => action.do === "zoom" && !disabled).map(({ label }) => label);
    };
    expect(zoom(1)).toEqual(["Zoom out", "Zoom in"]);
    expect(zoom(1.5)).toEqual(["Zoom out", "Normal size"]);
    expect(zoom(0.7)).toEqual(["Normal size", "Zoom in"]);
    expect(labels("main", { paused: true })).toContain("Play");
  });

  it("offers the start in the place of winding, while it's stuck getting to another part", () => {
    const places = (stuck: boolean) =>
      tilesFor("main", { ...STATUS, stuck }).map(({ label, x, y }) => ({ label, x, y }));
    const [usual, stuck] = [places(false), places(true)];
    expect(stuck).toEqual(
      usual.map((tile) => (tile.label === "Fast / rewind" ? { ...tile, label: "Play from the start" } : tile)),
    );
  });

  it("keeps what it offers over a stuck video apart, and in view", () => {
    const [start, keep] = tilesFor("stuck", { ...STATUS, canKeepPlace: true });
    expect([start?.label, keep?.label]).toEqual(["Play from the start", "Keep my place, lower quality"]);
    expect((start?.y ?? 0) + (start?.height ?? 0)).toBeLessThan(keep?.y ?? 0);
    expect((keep?.y ?? 0) + (keep?.height ?? 0)).toBeLessThanOrEqual(sizeOf("stuck").height);
  });

  it("greys out next and previous at the ends of the queue", () => {
    const greyed = (status: Partial<Status>) =>
      tilesFor("main", { ...STATUS, ...status }).flatMap(({ label, disabled }) => (disabled ? [label] : []));
    expect(greyed({})).toEqual([]);
    expect(greyed({ hasNext: false })).toEqual(["Next"]);
    expect(greyed({ hasPrevious: false })).toEqual(["Previous"]);
  });

  it("shows the usual types first, with any that matter here in the place of those they're most like", () => {
    const because = { reason: "the file name has it" };
    const seems = (screening: Screening) => ({ screening, shape: because, layout: because });
    const types = (page: "kind" | "moreKinds", screening: Screening, detected?: Screening) =>
      tilesFor(page, { ...STATUS, screening, detected: detected && seems(detected) })
        .filter(({ leaves }) => !leaves)
        .slice(1, -3);
    const labels = (...args: Parameters<typeof types>) => types(...args).map(({ label }) => label);
    expect(labels("kind", "180 LR")).toEqual(["180°", "Fisheye 190°", "360°", "Big screen"]);
    expect(labels("moreKinds", "180 LR")).toEqual(["150°", "Fisheye 180°", "Fisheye 200°", "Fisheye 220°"]);
    expect(labels("kind", "Fisheye200 LR")).toEqual(["180°", "Fisheye 200°", "360°", "Big screen"]);
    expect(labels("kind", "150 LR", "Fisheye190 LR")).toEqual(["150°", "Fisheye 190°", "360°", "Big screen"]);
    expect(labels("kind", "Fisheye200 LR", "Fisheye190 LR")).toEqual([
      "Fisheye 190°",
      "Fisheye 200°",
      "360°",
      "Big screen",
    ]);
    const [half, fisheye] = types("kind", "180 LR", "Fisheye190 LR");
    expect([half?.selected, half?.corner, fisheye?.selected, fisheye?.corner]).toEqual([
      true,
      undefined,
      false,
      "Detected",
    ]);
  });

  it("only takes staring at part of a list's videos, clear of their names and of the ways out", () => {
    for (const page of ["queue", "browse", "saved"] as const) {
      const tiles = tilesFor(page, STATUS);
      const close = tiles.find(({ label }) => label === "Close");
      for (const tile of tiles.filter(({ within }) => within)) {
        const box = stareBoxOf(tile);
        expect(box.width * box.height).toBeLessThan((tile.width * tile.height) / 5);
        expect(box.x).toBeGreaterThan(tile.x);
        expect(box.x + box.width).toBeLessThan((close?.x ?? 0) - 25);
        expect(tileAt(tiles, box.x + box.width / 2, tile.y + tile.height / 2)?.label ?? tile.label).toBe(tile.label);
      }
    }
  });

  it("says that the button for playing has to be looked away from, after pausing with it", () => {
    const play = (playWaits: boolean) =>
      tilesFor("main", { ...STATUS, paused: true, playWaits }).find(({ icon }) => icon === "play")?.label;
    expect([play(false), play(true)]).toEqual(["Play", "Look away, then back, to play"]);
  });

  it("says what the video seems to be, and why", () => {
    const shape = { reason: 'the file name has "MKX200"', against: 'The tag "180°" says otherwise' };
    const layout = { reason: "the left and right halves look alike" };
    expect(reasonsFor({ screening: "Fisheye200 LR", shape, layout })).toEqual({
      title: "Detected: Fisheye 200°, side by side",
      lines: [
        'Fisheye 200°: the file name has "MKX200". The tag "180°" says otherwise',
        "Side by side: the left and right halves look alike",
      ],
    });
  });

  it("can be closed from every page, and goes back from all but the first", () => {
    const leaving = (page: Page) =>
      tilesFor(page, STATUS)
        .filter(({ leaves }) => leaves)
        .map(({ label }) => label);
    expect(leaving("main")).toEqual(["Close menu"]);
    expect(leaving("unsure")).toEqual(["More types", "Close menu"]);
    expect(leaving("kind")).toEqual(["Back", "More types", "Close menu"]);
    for (const page of ["more", "display", "quality", "moreKinds", "timeline"] as const)
      expect(leaving(page)).toEqual(["Back", "Close menu"]);
  });

  it("has everything in its place", () => {
    const rows = (page: Page, status: Partial<Status> = {}) => {
      const tiles = tilesFor(page, { ...STATUS, ...status }).filter(({ leaves }) => !leaves);
      const tops = [...new Set(tiles.map(({ y }) => y))];
      return tops.map((top) => tiles.filter(({ y }) => y === top).map(({ label }) => label));
    };
    expect(rows("main")).toEqual([
      ["Previous marker", "Previous", "Pause", "Next", "Next marker"],
      ["Exit VR", "Fast / rewind", "Recentre", "Mute", "More"],
    ]);
    expect(rows("main", { hasMarkers: false })[0]).toEqual(["Previous", "Pause", "Next"]);
    expect(rows("more")).toEqual([
      ["Browse", "Zoom out", "Normal size", "Zoom in", "Display settings"],
      ["Queue", "Video type", "Quality", "Add to O count", "Rate", "Centre what I watch"],
    ]);
    // There's nothing to choose between with only one
    const qualities = STATUS.qualities?.slice(0, 1);
    expect(rows("more", { hasQueue: false, noMotion: true, qualities })[1]).toEqual([
      "Video type",
      "Add to O count",
      "Rate",
    ]);
    expect(rows("quality")).toEqual([
      ["Original file", "Original size, converted"],
      ["1080p", "720p", "480p", "240p"],
    ]);
    expect(tilesFor("quality", STATUS).filter(({ selected }) => selected)).toMatchObject([{ label: "720p" }]);
    expect(rows("queue").map(([label]) => label)).toEqual([3, 4, 5, 6, 7].map((n) => `${n}. Video ${n}`));
    expect(rows("browse")).toEqual([
      ["Video 3", "Video 4"],
      ["Video 5"],
      ["Filter & sort"],
      ["Saved filters"],
      ["Scenes"],
      ["Markers"],
    ]);
    expect(rows("saved")).toEqual([["No saved filter"], ["Long ones"], ["New"]]);
    expect(rows("saved", { saved: { filters: [], offset: 0 } })).toEqual([]);
    expect(rows("filter")).toEqual([
      ["VR videos", "Non-VR videos", "All videos"],
      ["Newest", "Random", "Highest rated", "Most played", "Z to A"],
      ["Unwatched", "Favourite performers"],
    ]);
    // It has an order of its own
    const wanted = { ...DEFAULT_WANTED, sort: "saved", saved: { id: "2", name: "New" } } as const;
    expect(rows("filter", { wanted })[1]?.slice(0, 2)).toEqual(["As saved", "Newest"]);
    expect(rows("browse", { wanted })).toContainEqual(["New"]);
    expect(tilesFor("saved", { ...STATUS, wanted }).filter(({ selected }) => selected)).toMatchObject([
      { label: "New" },
    ]);
  });

  it("stops the lenses and the picture from going too far, and can only go back to normal from somewhere else", () => {
    const disabled = (lensesMm: number, picturePercent: number) =>
      tilesFor("display", { ...STATUS, fit: { lensesMm, picturePercent } })
        .filter((tile) => tile.disabled)
        .map(({ label }) => label);
    expect(disabled(64, 100)).toEqual(["Lens fit: normal"]);
    expect(disabled(45, 70)).toEqual(["Lenses closer", "Lens fit: smaller"]);
    expect(disabled(80, 130)).toEqual(["Lenses further apart", "Lens fit: bigger"]);
  });

  it("has what a list's been scrolled to in its middle", () => {
    const middle = LIST.y + LIST.height / 2;
    const queue = { ...STATUS.queue, items: STATUS.queue?.items ?? [], offset: 4 * QUEUE_PITCH };
    const tiles = tilesFor("queue", { ...STATUS, queue });
    expect(tileAt(tiles, WIDTH / 2, middle)).toMatchObject({ label: "5. Video 5", selected: true });
    expect(tileAt(tiles, WIDTH / 2, middle - QUEUE_PITCH)?.label).toBe("4. Video 4");
    expect(rowsSeen(QUEUE_PITCH, 0).from).toBe(0);
    const { from, to } = rowsSeen(CARD_PITCH, 50 * CARD_PITCH);
    expect((50 - from) * CARD_PITCH).toBeGreaterThan(LIST.height / 2);
    expect((to - 50) * CARD_PITCH).toBeGreaterThan(LIST.height / 2);
  });

  it("says which of the videos is playing, and can't choose what's yet to load", () => {
    const browse = { ...STATUS.browse, items: [STATUS.browse?.items[1], undefined], from: 3 } as Status["browse"];
    const [playing, loading] = tilesFor("browse", { ...STATUS, browse });
    expect(playing).toMatchObject({ selected: true, corner: "1:05", disabled: false });
    expect(loading?.disabled).toBe(true);
  });

  it("can't filter by what's VR without a tag for it", () => {
    const tiles = tilesFor("filter", { ...STATUS, hasVrTag: false });
    const labels = (found: typeof tiles) => found.map(({ label }) => label);
    expect(labels(tiles.filter((tile) => tile.disabled))).toEqual(["VR videos", "Non-VR videos"]);
    expect(labels(tiles.filter((tile) => tile.selected))).toEqual(["All videos", "Z to A"]);
  });

  it("greys out the way there's no marker", () => {
    const disabled = (status: Partial<Status>) =>
      tilesFor("main", { ...STATUS, ...status })
        .filter((tile) => tile.disabled)
        .map(({ label }) => label);
    expect(disabled({})).toEqual([]);
    expect(disabled({ nextMarker: false })).toEqual(["Next marker"]);
    expect(disabled({ previousMarker: false })).toEqual(["Previous marker"]);
  });

  it("rates in whole stars, and in smaller steps if that's how Stash is set", () => {
    const tiles = (status: Partial<Status>) => tilesFor("rate", { ...STATUS, ...status });
    const whole = tiles({ rating: 60 });
    const stars = (from: Tile[]) => from.flatMap(({ star }) => star ?? []);
    expect(stars(whole)).toEqual([1, 1, 1, 0, 0]);
    expect(stars(tiles({}))).toEqual([0, 0, 0, 0, 0]);
    expect(whole.map(({ label }) => label)).not.toContain("1 stars more");
    const byHalves = tiles({ rating: 70, ratingSystem: { kind: "stars", step: 10 } });
    expect(stars(byHalves)).toEqual([1, 1, 1, 0.5, 0]);
    expect(stars(tiles({ rating: 80, ratingSystem: { kind: "decimal", step: 5 } }))).toEqual([]);
    const action = (label: string) => byHalves.find((tile) => tile.label === label)?.action;
    expect(action("0.5 stars more")).toEqual({ do: "rate", rating: 80 });
    expect(action("0.5 stars less")).toEqual({ do: "rate", rating: 60 });
    expect(action("No rating")).toEqual({ do: "rate" });
    const disabled = tiles({ ratingSystem: { kind: "decimal", step: 5 } }).filter((tile) => tile.disabled);
    expect(disabled.map(({ label }) => label)).toEqual(["0.5 less", "No rating"]);
  });

  it("rates out of 10 if that's how Stash is set", () => {
    const tiles = tilesFor("rate", { ...STATUS, rating: 80, ratingSystem: { kind: "decimal", step: 5 } });
    const whole = tiles.slice(1, 11);
    expect(whole.map(({ label }) => label)).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"]);
    expect(whole[0]?.action).toEqual({ do: "rate", rating: 10 });
    expect(whole.filter(({ selected }) => selected)).toMatchObject([{ label: "8" }]);
  });

  it("only sorts markers by what Stash can, and can leave them for the whole video", () => {
    const labels = (page: Page, status: Partial<Status>) =>
      tilesFor(page, { ...STATUS, ...status }).map((t) => t.label);
    const sorted = labels("filter", { kind: "markers" });
    expect(sorted).toEqual(expect.arrayContaining(["Newest", "Random", "Z to A"]));
    expect(sorted).not.toContain("Highest rated");
    expect(labels("main", { playsMarkers: true })).toContain("Watch the whole video");
    expect(labels("main", {})).not.toContain("Watch the whole video");
    const kinds = tilesFor("browse", { ...STATUS, kind: "markers" }).filter(({ joined }) => joined);
    expect(kinds).toMatchObject([
      { label: "Scenes", selected: false },
      { label: "Markers", selected: true },
    ]);
  });

  it("offers to take back what's been added to the O count", () => {
    const labels = (addedO: boolean) => tilesFor("more", { ...STATUS, addedO }).map(({ label }) => label);
    expect(labels(false)).toContain("Add to O count");
    expect(labels(true)).toContain("Remove from O count");
    expect(labels(true)).not.toContain("Add to O count");
  });

  it("keeps the timeline clear of what else can be chosen", () => {
    for (const page of ["main", "timeline", "kept"] as const) {
      const tiles = tilesFor(page, STATUS);
      for (let y = 0; y < HEIGHT; y++) {
        for (const x of [TIMELINE.x, WIDTH / 2 - 100, WIDTH / 2 + 100]) {
          expect(timelineAt(x, y) !== undefined && tileAt(tiles, x, y) !== undefined).toBe(false);
        }
      }
    }
  });

  it("has only the timeline after skipping, and a way to hide it once it's been looked at", () => {
    expect(tilesFor("skipped", STATUS)).toEqual([]);
    expect(tilesFor("kept", STATUS).map(({ label }) => label)).toEqual(["Hide timeline"]);
  });

  it("has what to do about a video that's stuck along with only the timeline", () => {
    const labels = (page: Page, more: Partial<Status>) =>
      tilesFor(page, { ...STATUS, ...more }).map(({ label }) => label);
    expect(labels("timeline", {})).toEqual(["Back", "Close menu"]);
    expect(labels("timeline", { stuck: true })).toEqual(["Play from the start", "Back", "Close menu"]);
    const both = ["Play from the start", "Keep my place, lower quality"];
    expect(labels("timeline", { stuck: true, canKeepPlace: true })).toEqual([...both, "Back", "Close menu"]);
    expect(labels("kept", { stuck: true, canKeepPlace: true })).toEqual([...both, "Hide timeline"]);
  });

  it("finds the place on the timeline", () => {
    const y = TIMELINE.y + 10;
    expect(timelineAt(TIMELINE.x + TIMELINE.width / 4, y)).toBeCloseTo(0.25);
    expect(timelineAt(TIMELINE.x - 10, y)).toBe(0);
    expect(timelineAt(WIDTH / 2, 20)).toBeUndefined();
  });

  it("writes times", () => {
    expect([clock(5), clock(605), clock(3723), clock(Number.NaN)]).toEqual(["0:05", "10:05", "1:02:03", "0:00"]);
  });
});

describe("staring", () => {
  it("shows nothing at first, as the viewer may only be looking past it", () => {
    const stare = new Stare<string>(1000);
    stare.look("a", 0);
    expect(stare.look("a", 200).progress).toBe(0);
    expect(stare.look("a", 240).progress).toBeCloseTo(0.05);
  });

  it("shows it at once when it's choosing the same thing again", () => {
    const stare = new Stare<string>(1000);
    stare.look("a", 0, true);
    expect(stare.look("a", 1000, true)).toEqual({ progress: 1, chosen: true });
    expect(stare.look("a", 1100, true).progress).toBeCloseTo(0.1);
  });

  it("goes on from where it was after slipping off for a moment, without counting that", () => {
    const stare = new Stare<string>(1000);
    stare.look("a", 0);
    stare.look("a", 600);
    expect(stare.look(undefined, 610)).toEqual({ progress: 0.5, chosen: false });
    expect(stare.on).toBe("a");
    expect(stare.look(undefined, 700).progress).toBe(0.5);
    expect(stare.look("a", 705).chosen).toBe(false);
    expect(stare.look("a", 1094).chosen).toBe(false);
    expect(stare.look("a", 1095).chosen).toBe(true);
  });

  it("starts again after looking off it for longer, or at something else", () => {
    const stare = new Stare<string>(1000);
    stare.look("a", 0);
    stare.look("a", 900);
    stare.look(undefined, 910);
    stare.look(undefined, 1010);
    expect(stare.on).toBeUndefined();
    stare.look("a", 1020);
    expect(stare.look("a", 1900)).toMatchObject({ chosen: false });
    stare.look("b", 1910);
    stare.look("a", 1920);
    expect(stare.look("a", 2910).chosen).toBe(false);
    expect(stare.look("a", 2920).chosen).toBe(true);
  });

  it("doesn't take slipping off what's just been chosen for looking away", () => {
    const stare = new Stare<string>(1000);
    stare.look("a", 0);
    stare.look("a", 1000);
    stare.look(undefined, 1010);
    stare.look("a", 1060);
    expect(stare.waits).toBe(true);
    expect(stare.look("a", 3000).chosen).toBe(false);
  });

  it("is quicker for what's easily undone, and slower for what isn't", () => {
    const [mute, next, exit] = (["mute", "next", "exit"] as const).map((each) => stareMsFor({ do: each }));
    expect(mute).toBeLessThan(next as number);
    expect(next).toBeLessThan(exit as number);
  });

  it("chooses once, until looking away", () => {
    const stare = new Stare<string>(1000);
    expect(stare.look("a", 0).chosen).toBe(false);
    expect(stare.look("a", 600)).toEqual({ progress: 0.5, chosen: false });
    expect(stare.look("a", 1000).chosen).toBe(true);
    expect(stare.look("a", 2500).chosen).toBe(false);
    stare.look(undefined, 2600);
    stare.look("a", 2700);
    expect(stare.look("a", 3700).chosen).toBe(true);
  });

  it("doesn't choose what turned up where the viewer was already looking", () => {
    const stare = new Stare<string>(1000);
    stare.hold();
    stare.look("a", 0);
    expect(stare.look("a", 5000).chosen).toBe(false);
    stare.look("b", 5100);
    expect(stare.look("b", 6100).chosen).toBe(true);
  });

  it("starts again for something else, and repeats what's meant to", () => {
    const stare = new Stare<string>(1000);
    stare.look("a", 0, true);
    expect(stare.look("b", 999, true).progress).toBe(0);
    expect(stare.look("b", 1999, true).chosen).toBe(true);
    expect(stare.look("b", 2999, true).chosen).toBe(true);
  });
});

it("says how the video's being played", () => {
  const words = (now: number, original?: string) =>
    qualityWords(STATUS.qualities?.map((each, i) => ({ ...each, isNow: i === now })) ?? [], original);
  expect(words(0, "3840 × 1920")).toBe("Playing the original file, 3840 × 1920");
  expect(words(0)).toBe("Playing the original file");
  expect(words(1)).toBe("Your server is converting this video at its original size");
  expect(words(3)).toBe("Your server is converting this video to 720p");
  expect(words(-1)).toBeUndefined();
});
