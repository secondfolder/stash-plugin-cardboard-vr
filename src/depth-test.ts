import { angleBetween, DEGREES, type Quaternion } from "./quaternion.ts";
import { turnFrom } from "./still-view.ts";

/** Heads wander by this much while they're keeping still, in degrees */
const WANDER = 1.5;
const STILL_MS = 1500;
/** It begins with the head still, from choosing it in the menu, so that doesn't count until it's moved this far */
const SET_OFF = 3;
/** How many times as far away it goes for each degree the head's turned to the right. 10° is half as far again */
const PER_DEGREE = 1.5 ** 0.1;
/** Looking this far up or down is over */
const DONE = 20;
/** And past this it's on the way there, and not for moving anything */
const LEAVING = 8;

export type DepthTestStep =
  /** How much of the time it takes has been spent keeping still, from 0 to 1 */
  | { is: "aiming"; still: number }
  /** The head's just been still for long enough */
  | { is: "placed" }
  /** How many times as far away as when it was placed it should be */
  | { is: "moving"; times: number }
  | { is: "done" };

/**
 * For comparing how far away things in the video seem with the pointer, in test builds. The pointer's put over something
 * by keeping still, and then goes nearer or further as the head turns
 */
export class DepthTest {
  private restedAt: Quaternion;
  private since: number;
  private hasSetOff = false;
  private placedAt?: Quaternion;
  private times = 1;

  constructor(
    private readonly start: Quaternion,
    now: number,
  ) {
    this.restedAt = start;
    this.since = now;
  }

  /** Call for every frame */
  frame(head: Quaternion, now: number): DepthTestStep {
    if (this.placedAt) {
      const { left, up } = turnFrom(this.placedAt, head);
      if (Math.abs(up) > DONE) return { is: "done" };
      if (Math.abs(up) < LEAVING) this.times = PER_DEGREE ** -left;
      return { is: "moving", times: this.times };
    }
    this.hasSetOff ||= angleBetween(this.start, head) > SET_OFF * DEGREES;
    if (!this.hasSetOff || angleBetween(this.restedAt, head) > WANDER * DEGREES) {
      this.restedAt = head;
      this.since = now;
    }
    const still = (now - this.since) / STILL_MS;
    if (still < 1) return { is: "aiming", still };
    this.placedAt = head;
    return { is: "placed" };
  }
}
