import { play } from "./play.ts";

/** What it needs of a player */
export interface Windable {
  currentTime(): number;
  currentTime(seconds: number): void;
  duration(): number;
  playbackRate(): number;
  playbackRate(rate: number): void;
  paused(): boolean;
  pause(): void;
  play(): Promise<void> | undefined;
  seeking(): boolean;
}

/** Looking this far to the side still plays normally, in degrees */
const MIDDLE = 7;
/** Looking this far gives the fastest */
const FULL = 35;
/** At the fastest, the whole video goes by in this long, in seconds, however long it is */
const WHOLE_VIDEO_IN = 10;
/** The slowest it winds, and so what very short videos are limited to */
const SLOWEST = 2;
/** For a video that hasn't said how long it is */
const FASTEST_IF_UNKNOWN = 32;
/** Browsers refuse to play any faster */
const MOST_PLAYED = 16;
/** The browser gets this long to show it can play at a speed, before jumping along instead */
const TRIAL_MS = 1000;
/** Jumps no closer together than this, so that there's time to see a picture */
const JUMP_MS = 250;

export function fastestFor(duration: number): number {
  return duration > 0 && Number.isFinite(duration) ? Math.max(SLOWEST, duration / WHOLE_VIDEO_IN) : FASTEST_IF_UNKNOWN;
}

/** The speed for looking so many degrees to the right. Below 0 is backwards, and 1 is normal */
export function speedFor(right: number, fastest: number): number {
  const size = Math.min(FULL, Math.abs(right));
  if (size < MIDDLE) return 1;
  const speed = speedForPush((size - MIDDLE) / (FULL - MIDDLE), fastest);
  return right > 0 ? speed : -speed;
}

/** The speed for going so much of the way, from 0 to 1, to as fast as it gets */
export const speedForPush = (part: number, fastest: number): number => SLOWEST * (fastest / SLOWEST) ** part;

/**
 * Plays forwards or backwards at any speed. iPhones can't play backwards, and only so fast forwards, so beyond that it
 * jumps along.
 */
export class Winder {
  private readonly normalRate: number;
  private readonly wasPlaying: boolean;
  /** Where it's got to, while jumping */
  private position?: number;
  private lastAt?: number;
  private jumpedAt = 0;
  /** The fastest the browser has been seen to fail at */
  private tooFast = Infinity;
  private trial?: { at: number; time: number; rate: number };

  constructor(
    private readonly player: Windable,
    /** The part of the video to stay in, in seconds */
    private readonly span = () => ({ from: 0, to: player.duration() }),
  ) {
    this.normalRate = player.playbackRate();
    this.wasPlaying = !player.paused();
  }

  /** Call for every frame */
  wind(speed: number, now: number): void {
    const elapsed = this.lastAt === undefined ? 0 : (now - this.lastAt) / 1000;
    this.lastAt = now;
    if (speed > 0 && speed < this.tooFast && speed <= MOST_PLAYED) this.playAt(speed, now);
    else this.jump(speed, elapsed, now);
  }

  private playAt(speed: number, now: number): void {
    if (this.position !== undefined) this.player.currentTime(this.position);
    this.position = undefined;
    if (this.player.paused()) play(this.player);
    // Changing it all the time makes the sound and picture stutter
    const rate = speed === 1 ? this.normalRate : Math.max(1, Math.round(speed * 2) / 2);
    if (this.trial?.rate !== rate) {
      try {
        this.player.playbackRate(rate);
      } catch {
        this.tooFast = rate;
        return;
      }
      this.trial = { at: now, time: this.player.currentTime(), rate };
    } else if (rate > 2 && now - this.trial.at > TRIAL_MS && !this.player.seeking()) {
      const got = (this.player.currentTime() - this.trial.time) / ((now - this.trial.at) / 1000);
      if (got < rate * 0.6) this.tooFast = rate;
      this.trial = { at: now, time: this.player.currentTime(), rate };
    }
  }

  private jump(speed: number, elapsed: number, now: number): void {
    this.trial = undefined;
    if (!this.player.paused()) this.player.pause();
    const { from, to } = this.span();
    // There's no telling for some
    const end = to > 0 ? Math.max(from, to - 0.5) : Infinity;
    this.position = Math.max(from, Math.min(end, (this.position ?? this.player.currentTime()) + speed * elapsed));
    if (this.player.seeking() || now - this.jumpedAt < JUMP_MS) return;
    this.jumpedAt = now;
    this.player.currentTime(this.position);
  }

  /** Where it is, which the player may still be catching up with */
  get time(): number {
    return this.position ?? this.player.currentTime();
  }

  /** Goes back to how it was playing */
  stop(): void {
    if (this.position !== undefined) this.player.currentTime(this.position);
    this.position = undefined;
    this.player.playbackRate(this.normalRate);
    if (this.wasPlaying && this.player.paused()) play(this.player);
    else if (!this.wasPlaying && !this.player.paused()) this.player.pause();
  }
}
