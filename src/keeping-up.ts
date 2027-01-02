/** How long to watch it for before saying. Stash sends several seconds at a time, so any less says little */
const WATCH_MS = 12_000;
/** Playing this much slower than it should be is more than a hiccup */
const SLOW = 0.8;
/** With nothing drawn for this long, such as in a tab that's hidden, there's no telling what happened meanwhile */
const GAP_MS = 1000;

type Playing = {
  /** Its address, which changes when Stash is asked to convert from somewhere else */
  src: string;
  /** Where it is, in seconds */
  time: number;
  /** Up to where it's come, in seconds */
  loaded: number;
  /** How fast it's meant to be playing, or 0 if it isn't */
  rate: number;
};

/**
 * Notices when a video that's being converted plays slower than it should, as the server can't convert it fast enough.
 *
 * Browsers needn't say they're waiting. The sound can go on, a few seconds at a time, with every picture too late to be
 * shown. So it goes by how far it's got.
 */
export class KeepingUp {
  private src?: string;
  private last = 0;
  private from?: { time: number; at: number };
  /** What had come when it began playing, and when any more last came. It comes a few seconds at a time */
  private came?: { first: number; since: number; loaded: number; at: number };

  /** For when it goes somewhere else */
  startAfresh(): void {
    this.from = undefined;
    this.came = undefined;
  }

  /**
   * Call for every frame
   *
   * @returns Now and then, whether it's been too slow, and how fast it's being converted, where 1 is as fast as it plays
   */
  frame({ src, time, loaded, rate }: Playing, now: number): { isSlow: boolean; speed: number } | undefined {
    if (src !== this.src) {
      this.src = src;
      this.startAfresh();
    }
    const gap = now - this.last;
    this.last = now;
    if (!rate || gap > GAP_MS) this.startAfresh();
    // It takes a while to start, which is no sign of how it goes on
    if (!rate || !time) return undefined;
    this.from ??= { time, at: now };
    this.came ??= { first: loaded, since: now, loaded, at: now };
    if (loaded > this.came.loaded) Object.assign(this.came, { loaded, at: now });
    const seconds = (now - this.from.at) / 1000;
    if (seconds * 1000 < WATCH_MS) return undefined;
    const played = time - this.from.time;
    this.from = { time, at: now };
    const { first, since, at } = this.came;
    const speed = at > since ? (this.came.loaded - first) / ((at - since) / 1000) : 0;
    return { isSlow: played < SLOW * seconds * rate, speed };
  }
}
