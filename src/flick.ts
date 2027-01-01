import { angleBetween, DEGREES, offsetFrom, type Quaternion } from "./quaternion.ts";

export type Flick = "left" | "right" | "nod";

/** What counts as one. Nods are made easier, as skipping by accident is worse than opening the menu by accident */
type Rules = {
  /** The speed it has to reach, in degrees a second. Looking around is slower */
  fast: number;
  /** The least it turns the head, in degrees */
  least: number;
  /** There and back takes no longer than this */
  longestMs: number;
  /** Comes back at least this much of the way */
  comeBack: number;
  /** How much further it goes in its own direction than across it */
  straight: number;
};
const SIDEWAYS: Rules = { fast: 80, least: 10, longestMs: 800, comeBack: 0.6, straight: 1.7 };
const NOD: Rules = { fast: 50, least: 6, longestMs: 1000, comeBack: 0.5, straight: 1.3 };

/** The most either turns the head */
const MOST = 60;
/** Slow enough to be the end of a movement, in degrees a second */
const STILL = 40;
/** A flick turns straight round. Stopping for this long means it was only a look at something */
const PAUSE_MS = 120;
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
  private fastest = 0;
  private restUntil = 0;
  private settling = false;
  private stillSince?: number;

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
      if (speed < NOD.fast) return undefined;
      this.from = before;
      this.stillSince = undefined;
      this.fastest = 0;
      this.furthest = { left: 0, up: 0, size: 0 };
    }
    if (speed > STILL / 2) this.stillSince = undefined;
    else this.stillSince ??= at;
    if (this.stillSince !== undefined && at - this.stillSince >= PAUSE_MS) {
      // Ready for a flick from here
      this.from = undefined;
      return undefined;
    }
    this.fastest = Math.max(this.fastest, speed);
    const { left, up } = offsetFrom(this.from.head, head);
    const size = Math.hypot(left, up);
    if (size > this.furthest.size) this.furthest = { left, up, size };
    const [across, along] = [Math.abs(this.furthest.left), Math.abs(this.furthest.up)];
    const rules = along > across ? NOD : SIDEWAYS;
    if (at - this.from.at > rules.longestMs || size > MOST) return this.finish(at);
    if (this.furthest.size < rules.least || size > this.furthest.size * (1 - rules.comeBack)) return undefined;

    const from = this.from.head;
    this.finish(at);
    const [main, other] = along > across ? [along, across] : [across, along];
    if (this.fastest < rules.fast || main < other * rules.straight) return undefined;
    if (rules === NOD) return { flick: "nod", from };
    return { flick: this.furthest.left > 0 ? "left" : "right", from };
  }

  private finish(at: number): undefined {
    this.from = undefined;
    this.settling = true;
    this.restUntil = at + REST_MS;
  }
}
