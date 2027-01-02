import { clock } from "./menu.ts";

/** Any sooner, and there's nothing to say but that it's loading */
const LONG_MS = 6000;
/** Later than `stayAt` gives up, or it would put the video back where it's stuck */
const STUCK_MS = 12_000;
/** This close to the start, in seconds, going there instead is no help */
const START_S = 1;

export const isLoading = (video: HTMLVideoElement): boolean =>
  !video.error &&
  (video.seeking || (!video.paused && !video.ended && video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA));

/** Firefox reads through the whole of some videos on Macs. See docs/vr-internals.md */
export const canBeSlowToSeek = (userAgent: string): boolean => /Macintosh.*Firefox\//.test(userAgent);

function howLong(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
}

/** What the viewer's told while the video's taking long to load, or to get to another part of it */
export class Waiting {
  private since?: number;
  private ms = 0;
  /** Where in the video it's going, in seconds, if it is */
  private to?: number;

  constructor(private readonly slowToSeek = canBeSlowToSeek(navigator.userAgent)) {}

  /** Call for every frame */
  frame(video: HTMLVideoElement | null, now: number): void {
    const loading = !!video && isLoading(video);
    const to = loading && video.seeking ? video.currentTime : undefined;
    // Going somewhere else is another wait
    if (!loading || to !== this.to) this.since = undefined;
    this.to = to;
    if (loading) this.since ??= now;
    this.ms = this.since === undefined ? 0 : now - this.since;
  }

  /** Whether there's more to say than that it's loading */
  get isLong(): boolean {
    return this.ms >= LONG_MS;
  }

  /** Whether to offer playing from the start. That's quick even while the browser's still looking for another part */
  get isStuck(): boolean {
    return this.ms >= STUCK_MS && this.isSeeking;
  }

  private get isSeeking(): boolean {
    return this.to !== undefined && this.to > START_S;
  }

  /** Only what's known. Why it's slow isn't, so with Firefox it's what can happen */
  get words(): string {
    if (!this.isLong) return "Loading...";
    const soFar = `(${howLong(this.ms)} so far)`;
    if (!this.isSeeking) return `Still waiting for the video ${soFar}`;
    const place = clock(this.to ?? 0);
    return this.slowToSeek && this.isStuck
      ? `Firefox can take minutes to get to ${place} in some videos ${soFar}`
      : `Still getting to ${place} in the video ${soFar}`;
  }
}
