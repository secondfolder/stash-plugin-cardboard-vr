import { angleBetween, DEGREES, offsetFrom, type Quaternion } from "./quaternion.ts";

export type Flick = "left" | "right" | "nod";

/** Faster than looking around, in degrees a second */
const FAST = 80;
/** Slow enough to be the end of a movement */
const STILL = 40;
/** The least and most a flick turns the head, in degrees */
const LEAST = 10;
const MOST = 60;
/** There and back takes no longer than this */
const LONGEST_MS = 800;
/** Comes back at least this much of the way */
const COME_BACK = 0.6;
/** How much further it goes in its own direction than across it */
const STRAIGHT = 1.7;
/** Coming back often goes too far, which isn't another flick */
const REST_MS = 250;
/** Speeds are measured over this long, as single steps are uneven */
const SPEED_MS = 45;

type Sample = { head: Quaternion; at: number };

/**
 * Spots a quick turn of the head that comes straight back: to the side, or a nod (up or down first, either will do).
 *
 * Measures from where the head was when it started, as the head sees it, so it works lying down too.
 */
export class FlickDetector {
  private recent: Sample[] = [];
  private from?: Sample;
  private furthest = { left: 0, up: 0, size: 0 };
  private restUntil = 0;
  private settling = false;

  /** Call with each position of the head. Also gives where the head was before the flick */
  add(head: Quaternion, at: number): { flick: Flick; from: Quaternion } | undefined {
    this.recent.push({ head, at });
    while (this.recent[1] && at - this.recent[1].at >= SPEED_MS) this.recent.shift();
    const before = this.recent[0];
    if (!before || at === before.at) return undefined;
    const speed = angleBetween(before.head, head) / DEGREES / ((at - before.at) / 1000);

    if (this.settling) {
      if (speed < STILL && at > this.restUntil) this.settling = false;
      return undefined;
    }
    if (!this.from) {
      if (speed < FAST) return undefined;
      this.from = before;
      this.furthest = { left: 0, up: 0, size: 0 };
    }
    const { left, up } = offsetFrom(this.from.head, head);
    const size = Math.hypot(left, up);
    if (size > this.furthest.size) this.furthest = { left, up, size };
    if (at - this.from.at > LONGEST_MS || size > MOST) return this.finish(at);
    if (this.furthest.size < LEAST || size > this.furthest.size * (1 - COME_BACK)) return undefined;

    const from = this.from.head;
    this.finish(at);
    const [across, along] = [Math.abs(this.furthest.left), Math.abs(this.furthest.up)];
    if (across > along * STRAIGHT) return { flick: this.furthest.left > 0 ? "left" : "right", from };
    if (along > across * STRAIGHT) return { flick: "nod", from };
    return undefined;
  }

  private finish(at: number): undefined {
    this.from = undefined;
    this.settling = true;
    this.restUntil = at + REST_MS;
  }
}
