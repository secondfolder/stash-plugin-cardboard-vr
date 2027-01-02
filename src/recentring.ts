import { angleApart, DEGREES, forward, type Quaternion, type Vector } from "./quaternion.ts";

/** Holding still is staying within this much, in degrees, for this long */
const STILL = 1.5;
const STILL_MS = 1200;
/** It starts with the viewer looking at the button, so that isn't what they want in front of them */
const MOVED = 3;
/** Time to read what's next, and to turn back */
const TURN_BACK_MS = 1500;

/**
 * Recentring, in two steps: the viewer points at part of the video, and then shows which way is straight ahead for them.
 * The phone can't tell, if they've lain down or turned their chair.
 */
export class Recentring {
  /** Whether it's now waiting for them to look ahead, with what they pointed at going along */
  private pointed = false;
  private readonly from: Vector;
  private moved = false;
  private since: number;
  private still?: { at: Vector; since: number };

  constructor(head: Quaternion, now: number) {
    this.from = forward(head);
    this.since = now;
  }

  get words(): string {
    return this.pointed ? "Now look straight ahead" : "Look at what you want in front of you";
  }

  /**
   * Call for every frame
   *
   * @param skips Whether to do this step now, without waiting for the head to be still
   * @returns How far through holding still it is, and what's done once it has been
   */
  frame(head: Quaternion, now: number, skips: boolean): { progress: number; does?: "hold" | "let go" } {
    const at = forward(head);
    this.moved ||= angleApart(this.from, at) > MOVED * DEGREES;
    const waits = this.pointed ? now - this.since < TURN_BACK_MS : !this.moved;
    if (waits) this.still = undefined;
    else if (!this.still || angleApart(this.still.at, at) > STILL * DEGREES) this.still = { at, since: now };
    const progress = this.still ? Math.min(1, (now - this.still.since) / STILL_MS) : 0;
    if (!skips && progress < 1) return { progress };
    this.still = undefined;
    if (this.pointed) return { progress: 1, does: "let go" };
    this.pointed = true;
    this.since = now;
    return { progress: 0, does: "hold" };
  }
}
