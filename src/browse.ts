import { MARKER_SORTS } from "./menu.ts";
import type { ClipList } from "./clips.ts";
import { type Clip, findMarkers, inScenes, type MarkerSearch } from "./find-markers.ts";
import { findScenes, findVrTag, type Order, randomly, tagged } from "./find-scenes.ts";
import {
  type Finds,
  type Kind,
  listSavedFilters,
  loadSavedFilter,
  narrowed,
  type SavedFilter,
} from "./saved-filters.ts";
import { goToScene } from "./scene-links.ts";
import { storage } from "./storage.ts";
import { warnOnce } from "./vr-internals.ts";

/** One of Stash's videos or markers */
export type Found = {
  id: string;
  title: string;
  seconds?: number;
  picture?: string;
  vr: boolean;
  /** What to play, if it's a marker */
  clip?: Clip;
};

export type Show = "vr" | "flat" | "all";
/** "saved" is the order that the saved filter has */
export type Sort = "saved" | "added" | "random" | "rating" | "plays" | "title";
/** Which videos to show, or whose markers, and in what order */
export type Wanted = {
  show: Show;
  sort: Sort;
  /** The other way round */
  reversed: boolean;
  unwatched: boolean;
  favourites: boolean;
  /** One of Stash's own filters. The rest then narrows down what it finds */
  saved?: SavedFilter;
};

/** Stash's names for them, and which way round they go to start with */
const SORTS: Record<Exclude<Sort, "saved">, { by: string; direction: "ASC" | "DESC" }> = {
  added: { by: "created_at", direction: "DESC" },
  random: { by: "random", direction: "ASC" },
  rating: { by: "rating", direction: "DESC" },
  plays: { by: "play_count", direction: "DESC" },
  title: { by: "title", direction: "ASC" },
};
const DEFAULT_ORDER = "added";
export const DEFAULT_WANTED: Wanted = {
  show: "vr",
  sort: DEFAULT_ORDER,
  reversed: false,
  unwatched: false,
  favourites: false,
};

const KEY = "cardboard-vr-browse";
const PAGE = 40;
/** After this long, there may be others */
const STALE_MS = 10 * 60_000;
const RETRY_MS = 5000;
/** How many of those around the chosen one go in the queue */
const QUEUED = { before: 20, after: 60 };

type Remembered = { kind: Kind; wanted: Record<Kind, Wanted> };

function readWanted(kept: Partial<Wanted> | undefined, sorts: readonly string[]): Wanted {
  const { show, sort, ...rest } = { ...DEFAULT_WANTED, ...kept };
  return {
    ...rest,
    show: ["vr", "flat", "all"].includes(show) ? show : DEFAULT_WANTED.show,
    sort: sorts.includes(sort) && (sort !== "saved" || rest.saved) ? sort : DEFAULT_WANTED.sort,
  };
}

function remembered(): Remembered {
  let kept: Partial<Wanted> & { kind?: Kind; markers?: Partial<Wanted>; scenes?: Partial<Wanted> } = {};
  try {
    kept = JSON.parse(storage.get(KEY) ?? "{}") ?? {};
  } catch {
    // Then it's as if there was nothing
  }
  const { kind, markers, scenes = kept } = kept;
  return {
    kind: kind === "markers" ? kind : "scenes",
    wanted: {
      // By themselves, from before there were markers
      scenes: readWanted(scenes, ["saved", ...Object.keys(SORTS)]),
      markers: readWanted(markers, MARKER_SORTS),
    },
  };
}

/** Shuffled orders are made here, to be the same for every page */
const savedOrder = (finds: Finds | undefined): { by: string; direction: Order["direction"] } =>
  finds
    ? { by: finds.sort.startsWith("random") ? "random" : finds.sort, direction: finds.direction }
    : SORTS[DEFAULT_ORDER];

/** Chooses from all of Stash's videos or markers, which are loaded as they're got to */
export class Browse {
  private readonly remembered = remembered();
  /** How many there are, once that's known */
  count?: number;
  failed = false;
  /** Whether Stash has been told which tag VR videos have. Otherwise it can't show only those */
  hasVrTag = true;
  /** Stash's own, once they've been asked for */
  savedFilters?: SavedFilter[];
  savedFailed = false;
  /** What the one that's wanted finds */
  private finds?: Finds;
  /** How the markers that are there were found, if it's those */
  private markerSearch?: MarkerSearch;
  private vrTag?: string;
  private order = randomly();
  private pages = new Map<number, Found[]>();
  private startedAt = -Infinity;
  private loading = false;
  private retryAt = 0;
  /** Counts up with each search, so that what's found for the one before is dropped */
  private search = 0;

  get kind(): Kind {
    return this.remembered.kind;
  }
  /** Each kind has its own */
  get wanted(): Wanted {
    return this.remembered.wanted[this.kind];
  }

  /** @returns Whether it's started again, from the first */
  open(now: number): boolean {
    if (!this.failed && now - this.startedAt < STALE_MS) return false;
    this.begin(now);
    return true;
  }

  change(to: Partial<Wanted>, now: number): void {
    this.remembered.wanted[this.kind] = { ...this.wanted, ...to };
    this.remember();
    this.begin(now);
  }

  /** Between videos and markers */
  turnTo(kind: Kind, now: number): void {
    this.remembered.kind = kind;
    this.savedFilters = undefined;
    this.remember();
    this.begin(now);
  }

  private remember(): void {
    const { kind, wanted } = this.remembered;
    storage.set(KEY, JSON.stringify({ kind, ...wanted }));
  }

  /** Choosing the same order again turns it round, or shuffles it again */
  sortBy(sort: Sort, now: number): void {
    const again = sort === this.wanted.sort && sort !== "random";
    this.change({ sort, reversed: again && !this.wanted.reversed }, now);
  }

  /** In the order that it was saved with, until another's chosen. Without one, it's back to all of them */
  use(saved: SavedFilter | undefined, now: number): void {
    const sort = saved ? "saved" : this.wanted.sort === "saved" ? DEFAULT_WANTED.sort : this.wanted.sort;
    this.change({ saved, sort, ...(saved && { reversed: false }) }, now);
  }

  /** Each time they're looked at, as they may have been changed since */
  async findSaved(): Promise<void> {
    this.savedFailed = false;
    const { kind } = this;
    try {
      const found = await listSavedFilters(kind);
      if (this.kind === kind) this.savedFilters = found;
    } catch (error) {
      warnOnce(`Couldn't get the saved filters: ${error}`);
      this.savedFailed = true;
    }
  }

  private begin(now: number): void {
    this.search++;
    this.order = randomly();
    this.startedAt = now;
    this.pages.clear();
    this.count = undefined;
    this.failed = false;
    this.loading = false;
    this.retryAt = 0;
    void this.load(0, now);
  }

  /** Those from one place in the order up to another, with gaps for what's still loading */
  items(from: number, to: number, now: number): (Found | undefined)[] {
    if (this.count === undefined) return [];
    const end = Math.min(this.count, to);
    const missing = [from, end - 1, end + PAGE / 2]
      .filter((place) => place >= 0 && place < (this.count ?? 0))
      .map((place) => Math.floor(place / PAGE))
      .find((page) => !this.pages.has(page));
    if (missing !== undefined && now >= this.retryAt) void this.load(missing, now);
    return Array.from({ length: Math.max(0, end - from) }, (_, i) => this.at(from + i));
  }

  private at(place: number): Found | undefined {
    return this.pages.get(Math.floor(place / PAGE))?.[place % PAGE];
  }

  private async load(page: number, now: number): Promise<void> {
    if (this.loading) return;
    this.loading = true;
    const { search } = this;
    try {
      if (page === 0) {
        this.vrTag = (await findVrTag())?.id;
        this.hasVrTag = this.vrTag !== undefined;
        const { saved } = this.wanted;
        const finds = saved && (await loadSavedFilter(saved.id, this.kind));
        if (this.search !== search) return;
        this.finds = finds;
        // It's been deleted
        if (saved && !finds) return this.use(undefined, now);
      }
      if (this.search !== search) return;
      const { count, found } = await this.find(page);
      if (this.search !== search) return;
      this.count = count;
      this.pages.set(page, found);
    } catch (error) {
      if (this.search !== search) return;
      warnOnce(`Couldn't get the ${this.kind}: ${error}`);
      // What's there already can still be chosen from
      if (this.count === undefined) this.failed = true;
      this.retryAt = now + RETRY_MS;
    }
    this.loading = false;
  }

  private async find(page: number): Promise<{ count: number; found: Found[] }> {
    const { show, sort, reversed, unwatched, favourites } = this.wanted;
    const { finds } = this;
    const { by, direction } = sort === "saved" ? savedOrder(finds) : SORTS[sort];
    const other = direction === "ASC" ? "DESC" : "ASC";
    const filter: Omit<Order, "page"> = {
      ...(finds?.q && { q: finds.q }),
      per_page: PAGE,
      sort: by === "random" ? this.order : by,
      direction: reversed ? other : direction,
    };
    const byTag = show !== "all" && this.vrTag ? { tag: this.vrTag, has: show === "vr" } : undefined;
    const rest = {
      ...(unwatched && { play_count: { value: 0, modifier: "EQUALS" } }),
      ...(favourites && { performer_favorite: true }),
    };
    if (this.kind === "markers") {
      const markers = inScenes(finds?.rules ?? {}, rest, byTag);
      const search: MarkerSearch = { filter, markers, vrTag: this.vrTag };
      const { count, clips } = await findMarkers(search, page + 1);
      this.markerSearch = search;
      const found = clips.map((clip) => {
        const { id, title, from, to, picture, vr } = clip;
        return { id, title, seconds: to - from, picture, vr, clip };
      });
      return { count, found };
    }
    const scenes = finds
      ? narrowed(finds.rules, rest, byTag)
      : { ...(byTag && { tags: tagged(byTag.tag, byTag.has ? "INCLUDES" : "EXCLUDES") }), ...rest };
    type Scene = {
      id: string;
      title?: string;
      files: { basename: string; duration: number }[];
      paths: { screenshot?: string };
      tags: { id: string }[];
    };
    const fields = "id title files { basename duration } paths { screenshot } tags { id }";
    const { count, scenes: all } = await findScenes<Scene>(fields, { ...filter, page: page + 1 }, scenes);
    const found = all.map(({ id, title, files, paths, tags }) => ({
      id,
      title: title || files[0]?.basename || "Untitled",
      seconds: files[0]?.duration,
      picture: paths.screenshot,
      vr: tags.some((tag) => tag.id === this.vrTag),
    }));
    return { count, found };
  }

  /** Goes to a video, with those around it as the queue */
  play(id: string): void {
    const all = [...this.pages].sort(([a], [b]) => a - b).flatMap(([, found]) => found.map((video) => video.id));
    const place = all.indexOf(id);
    const queue = all.slice(Math.max(0, place - QUEUED.before), place + QUEUED.after);
    goToScene(id, queue);
  }

  /** Markers to play from one of them on, in the order they're in */
  clipsFrom(id: string): ClipList | undefined {
    const { pages, markerSearch: search } = this;
    const from = [...pages].find(([, found]) => found.some((each) => each.id === id))?.[0];
    if (from === undefined || !search) return undefined;
    // Pages can have been scrolled past without loading
    let [first, last] = [from, from];
    while (pages.has(first - 1)) first--;
    while (pages.has(last + 1)) last++;
    const clips = Array.from({ length: last - first + 1 }, (_, i) => pages.get(first + i) ?? [])
      .flat()
      .flatMap(({ clip }) => clip ?? []);
    const hasMore = (last + 1) * PAGE < (this.count ?? 0);
    // Stash counts them from 1
    const next = hasMore ? { search, page: last + 2 } : undefined;
    return { clips, at: clips.findIndex((clip) => clip.id === id), next };
  }
}
