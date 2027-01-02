import { type Clip, findMarkers, type MarkerSearch } from "./find-markers.ts";
import { warnOnce } from "./vr-internals.ts";

/** Markers to play one after another */
export type ClipList = {
  clips: Clip[];
  /** Which of them it's up to */
  at: number;
  /** Where the rest are, if there are more */
  next?: { search: MarkerSearch; page: number };
};

/** More are loaded with this many left to play */
const AHEAD = 10;

/**
 * The markers that are being played, if that's what the viewer's chosen to watch rather than whole videos. There's one
 * for the whole page, as they go from scene to scene.
 */
class Clips {
  private list?: ClipList;
  /** Whether its scene is the one in the player */
  private isThere = false;
  /** The scene that was in the player as it went there */
  private cameFrom?: string;
  private loading = false;
  /** Whether the video's been put at its start */
  isPlaced = false;
  /** Whether any of it has been seen since */
  hasBegun = false;

  /** @returns The one to play first */
  start(list: ClipList): Clip | undefined {
    this.list = { ...list };
    return this.goTo(list.at);
  }

  /** Goes on from part of the way through one, after the page was reloaded */
  restore(list: ClipList | undefined): void {
    if (!list) return;
    this.start(list);
    this.isPlaced = true;
  }

  stop(): void {
    this.list = undefined;
  }

  /** What there is to go on with if the page is reloaded */
  get left(): ClipList | undefined {
    return this.list;
  }

  get at(): number {
    return this.list?.at ?? 0;
  }
  get all(): readonly Clip[] {
    return this.list?.clips ?? [];
  }
  get current(): Clip | undefined {
    return this.list?.clips[this.list.at];
  }
  /** Whether there are others that haven't been loaded yet */
  get hasMore(): boolean {
    return !!this.list?.next;
  }

  /** @returns The one that's there, if there is one */
  goTo(at: number): Clip | undefined {
    const clip = this.list?.clips[at];
    if (!this.list || !clip) return undefined;
    this.list.at = at;
    this.isThere = false;
    this.cameFrom = undefined;
    this.isPlaced = false;
    this.hasBegun = false;
    if (this.list.clips.length - at <= AHEAD) void this.loadMore();
    return clip;
  }

  /**
   * The one that's playing, for the scene that's in the player. That can still be the one before for a moment. Once it's
   * neither, the viewer's gone elsewhere, and isn't watching these any more.
   */
  in(scene: string | undefined): Clip | undefined {
    const { current } = this;
    if (!current || !scene) return undefined;
    if (scene === current.scene) {
      this.isThere = true;
      return current;
    }
    this.cameFrom ??= scene;
    if (this.isThere || scene !== this.cameFrom) this.stop();
    return undefined;
  }

  async loadMore(): Promise<void> {
    const { list } = this;
    if (!list?.next || this.loading) return;
    this.loading = true;
    const { search, page } = list.next;
    try {
      const { count, clips } = await findMarkers(search, page);
      const known = new Set(list.clips.map(({ id }) => id));
      list.clips = [...list.clips, ...clips.filter(({ id }) => !known.has(id))];
      const isLast = !clips.length || page * search.filter.per_page >= count;
      list.next = isLast ? undefined : { search, page: page + 1 };
    } catch (error) {
      // It's tried again at the next one
      warnOnce(`Couldn't get more markers: ${error}`);
    }
    this.loading = false;
  }
}

export const clips = new Clips();
