import { findScenes, findVrTag, type Order, randomly, tagged } from "./find-scenes.ts";
import { goToScene } from "./scene-links.ts";
import { storage } from "./storage.ts";
import { warnOnce } from "./vr-internals.ts";

/** One of Stash's videos */
export type Found = { id: string; title: string; seconds?: number; picture?: string; vr: boolean };

export type Show = "vr" | "flat" | "all";
export type Sort = "added" | "random" | "rating" | "plays" | "title";
/** Which videos to show, and in what order */
export type Wanted = {
  show: Show;
  sort: Sort;
  /** The other way round */
  reversed: boolean;
  unwatched: boolean;
  favourites: boolean;
};

/** Stash's names for them, and which way round they go to start with */
const SORTS: Record<Sort, { by: string; direction: "ASC" | "DESC" }> = {
  added: { by: "created_at", direction: "DESC" },
  random: { by: "random", direction: "ASC" },
  rating: { by: "rating", direction: "DESC" },
  plays: { by: "play_count", direction: "DESC" },
  title: { by: "title", direction: "ASC" },
};
export const DEFAULT_WANTED: Wanted = {
  show: "vr",
  sort: "added",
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

function saved(): Wanted {
  try {
    const { show, sort, ...rest } = { ...DEFAULT_WANTED, ...JSON.parse(storage.get(KEY) ?? "{}") };
    return {
      ...rest,
      show: ["vr", "flat", "all"].includes(show) ? show : DEFAULT_WANTED.show,
      sort: sort in SORTS ? sort : DEFAULT_WANTED.sort,
    };
  } catch {
    return DEFAULT_WANTED;
  }
}

/** Chooses from all of Stash's videos, which are loaded as they're got to */
export class Browse {
  wanted = saved();
  /** How many there are, once that's known */
  count?: number;
  failed = false;
  /** Whether Stash has been told which tag VR videos have. Otherwise it can't show only those */
  hasVrTag = true;
  private vrTag?: string;
  private order = randomly();
  private pages = new Map<number, Found[]>();
  private startedAt = -Infinity;
  private loading = false;
  private retryAt = 0;
  /** Counts up with each search, so that what's found for the one before is dropped */
  private search = 0;

  /** @returns Whether it's started again, from the first */
  open(now: number): boolean {
    if (!this.failed && now - this.startedAt < STALE_MS) return false;
    this.begin(now);
    return true;
  }

  change(to: Partial<Wanted>, now: number): void {
    this.wanted = { ...this.wanted, ...to };
    storage.set(KEY, JSON.stringify(this.wanted));
    this.order = randomly();
    this.begin(now);
  }

  /** Choosing the same order again turns it round, or shuffles it again */
  sortBy(sort: Sort, now: number): void {
    const again = sort === this.wanted.sort && sort !== "random";
    this.change({ sort, reversed: again && !this.wanted.reversed }, now);
  }

  private begin(now: number): void {
    this.search++;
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
      }
      if (this.search !== search) return;
      const { count, found } = await this.find(page);
      if (this.search !== search) return;
      this.count = count;
      this.pages.set(page, found);
    } catch (error) {
      if (this.search !== search) return;
      warnOnce(`Couldn't get the videos: ${error}`);
      // What's there already can still be chosen from
      if (this.count === undefined) this.failed = true;
      this.retryAt = now + RETRY_MS;
    }
    this.loading = false;
  }

  private async find(page: number): Promise<{ count: number; found: Found[] }> {
    const { show, sort, reversed, unwatched, favourites } = this.wanted;
    const { by, direction } = SORTS[sort];
    const other = direction === "ASC" ? "DESC" : "ASC";
    const filter: Order = {
      page: page + 1,
      per_page: PAGE,
      sort: by === "random" ? this.order : by,
      direction: reversed ? other : direction,
    };
    const scenes = {
      ...(show !== "all" && this.vrTag && { tags: tagged(this.vrTag, show === "vr" ? "INCLUDES" : "EXCLUDES") }),
      ...(unwatched && { play_count: { value: 0, modifier: "EQUALS" } }),
      ...(favourites && { performer_favorite: true }),
    };
    type Scene = {
      id: string;
      title?: string;
      files: { basename: string; duration: number }[];
      paths: { screenshot?: string };
      tags: { id: string }[];
    };
    const fields = "id title files { basename duration } paths { screenshot } tags { id }";
    const { count, scenes: all } = await findScenes<Scene>(fields, filter, scenes);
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
}
