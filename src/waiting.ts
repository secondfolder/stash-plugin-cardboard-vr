import { clock } from "./menu.ts";
import { PictureWatch } from "./picture-watch.ts";
import type { TooSlow } from "./video-actions.ts";

/** Any sooner, and there's nothing to say but that it's loading */
const LONG_MS = 6000;
/** However slow the connection is, the start may be worth having instead by now */
const STUCK_MS = 12_000;
/** By now, some of what's there has come over even a slow connection, if that's what it's waiting for */
const TELLING_MS = 4000;
/** `progress` events come about three times a second while anything's arriving */
const ARRIVING = 4;
/** What's loaded to get to a place can start this much before it, in seconds, at the keyframe it's decoded from */
const LEADS_UP_S = 15;
/** With this much loaded from a place on, in seconds, it's not the connection that getting there waits for... */
const ENOUGH_S = 3;
/** ...once it's had that for this long */
const HAD_ENOUGH_MS = 1000;
/** What's being converted can stop for this long without the browser saying so. See docs/vr-internals.md */
const HELD_MS = 2500;
/** With no frames for this long there's no telling whether it went on meanwhile */
const GAP_MS = 1000;
/** This close to the start, in seconds, going there instead is no help */
const START_S = 1;

const isLoading = (video: HTMLVideoElement): boolean =>
  !video.error &&
  (video.seeking || (!video.paused && !video.ended && video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA));

function howLong(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
}

const hasNear = ({ buffered }: HTMLVideoElement, place: number): boolean =>
  Array.from({ length: buffered.length }).some(
    (_, i) => buffered.start(i) <= place + START_S && buffered.end(i) >= place - LEADS_UP_S,
  );

function hasEnough({ buffered, duration }: HTMLVideoElement, place: number): boolean {
  const until = Math.min(place + ENOUGH_S, (duration || Infinity) - START_S);
  return Array.from({ length: buffered.length }).some((_, i) => buffered.start(i) <= place && buffered.end(i) >= until);
}

/** What the viewer's told while the video's taking long to load, or to get to another part of it */
export class Waiting {
  private since?: number;
  private ms = 0;
  /** Where in the video it is or is going, in seconds */
  private place = 0;
  private isSeeking = false;
  private isConverted = false;
  /** Whether it's getting there that's slow, and not the connection. See docs/vr-internals.md */
  isSlowSeek = false;
  /** Whether it's playing, but the browser has no picture for it. See docs/vr-internals.md */
  hasNoPicture = false;
  private readonly picture = new PictureWatch();
  /** Since when it's had enough loaded to be where it's going */
  private enoughSince?: number;
  /** Set while it's playing, but the server can't convert it fast enough for that to be any good */
  tooSlow?: TooSlow;
  /** Whether it ought to be playing, but has got no further for a while */
  isHeld = false;
  private moved = { time: 0, at: 0 };
  private last = 0;
  isLoading = false;
  private video?: HTMLVideoElement | null;
  /** How many times more of the video has arrived during this wait */
  private arrived = 0;
  private readonly countArrived = () => void this.arrived++;

  /**
   * Call for every frame
   *
   * @param place Where it is, which the video itself doesn't know if Stash is converting it
   */
  frame(video: HTMLVideoElement | null, now: number, place: number, isConverted = false): void {
    if (video !== this.video) {
      this.video?.removeEventListener("progress", this.countArrived);
      video?.addEventListener("progress", this.countArrived);
      this.video = video;
      this.since = undefined;
    }
    this.hasNoPicture = this.picture.frame(isConverted ? null : video, now);
    this.isHeld = !!video && isConverted && this.hasStopped(video, now);
    this.isLoading = !!video && (isLoading(video) || this.isHeld);
    if (!video || !this.isLoading) {
      this.since = undefined;
      this.ms = 0;
      this.isSlowSeek = false;
      return;
    }
    // Going somewhere else is another wait, and so is having it converted
    if (this.since === undefined || isConverted !== this.isConverted || Math.abs(place - this.place) > START_S) {
      this.since = this.isHeld ? this.moved.at : now;
      this.place = place;
      this.isConverted = isConverted;
      this.arrived = 0;
      this.enoughSince = undefined;
      this.isSlowSeek = false;
    }
    this.ms = now - this.since;
    // What's converted from there on has its own times, from 0
    this.isSeeking = video.seeking || (isConverted && !video.currentTime);
    if (!hasEnough(video, this.place)) this.enoughSince = undefined;
    else this.enoughSince ??= now;
    // It stays so, as it can have loaded all there is by the time it gets there
    if (video.seeking && !isConverted && this.ms >= TELLING_MS) this.isSlowSeek ||= this.seemsSlowSeek(video, now);
  }

  private hasStopped(video: HTMLVideoElement, now: number): boolean {
    const isMeantTo = !video.paused && !video.ended && !video.seeking && !video.error;
    const isGap = now - this.last > GAP_MS;
    this.last = now;
    if (!isMeantTo || isGap || video.currentTime !== this.moved.time) this.moved = { time: video.currentTime, at: now };
    return now - this.moved.at >= HELD_MS;
  }

  /** Either it has what it needs and still isn't there, or more keeps arriving and none of it's for there */
  private seemsSlowSeek(video: HTMLVideoElement, now: number): boolean {
    if (!hasNear(video, this.place)) return this.arrived >= ARRIVING;
    // It can go on loading the rest of the file all the while
    const hadEnough = this.enoughSince !== undefined && now - this.enoughSince >= HAD_ENOUGH_MS;
    return hadEnough || video.networkState === HTMLMediaElement.NETWORK_IDLE;
  }

  /** Whether it's the browser that has trouble with this part of the video, which it wouldn't if that was converted */
  get isBrowsers(): boolean {
    return this.isSlowSeek || this.hasNoPicture;
  }

  /** Whether there's more to say than that it's loading */
  get isLong(): boolean {
    return this.ms >= LONG_MS || this.isBrowsers || this.isHeld || !!this.tooSlow;
  }

  /** Whether to offer playing from the start. That's sooner if that's sure to be quicker */
  get isStuck(): boolean {
    if (this.tooSlow === "play the original" || this.hasNoPicture) return true;
    return this.place > START_S && (this.isSlowSeek || this.ms >= STUCK_MS);
  }

  get words(): string {
    if (this.tooSlow === "lower the quality") return "Your server can't keep up. Try a lower quality, under More";
    if (this.tooSlow) return "Your server can't convert this video fast enough to play it";
    if (this.hasNoPicture) return "Your browser can't show the picture for this part of the video";
    if (!this.isLong) return "Loading...";
    const soFar = `(${howLong(this.ms)} so far)`;
    if (this.isConverted && !this.isSeeking) return `Waiting for your server to convert more of the video ${soFar}`;
    if (this.isConverted) return `Your server is converting the video from ${clock(this.place)} ${soFar}`;
    if (!this.isSeeking || this.place <= START_S) return `Still waiting for the video ${soFar}`;
    const place = clock(this.place);
    return this.isSlowSeek
      ? `Your browser is slow to get to ${place} in this video ${soFar}`
      : `Still getting to ${place} in the video ${soFar}`;
  }
}
