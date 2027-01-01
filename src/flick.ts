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
/** A movement started from where the head was last still, unless it had been moving slowly for longer than this */
const STARTED_MS = 200;
/** A frame that took longer than this counts as this long there, as there's no telling what the head did meanwhile */
const LONGEST_FRAME_MS = 50;
/**
 * A frame that's late can have been given where the head was well before it, so that a movement seems to slow down in the
 * middle. So having moved by more than this, in degrees, it's only still once it's been slow for two frames running
 */
const SWAY = 1.5;

type Sample = { head: Quaternion; at: number };

/** A movement that may turn out to be one, measured from where the head was when it started */
type Attempt = {
  from: Sample;
  furthest: { left: number; up: number; size: number };
  fastest: number;
  stillSince?: number;
};

/**
 * Spots a quick turn of the head that comes straight back: to the side, or a nod (up or down first, either will do).
 *
 * Measures from where the head was when it started, as the head sees it, so it works lying down too.
 */
export class FlickDetector {
  private recent: Sample[] = [];
  /** When the head was last still. Frames can be far enough apart for a movement to be well under way once it's fast */
  private rest?: Sample;
  private movingMs = 0;
  private wasSlow = false;
  private lastAt = 0;
  /** Oldest first. Turning round could be the middle of a flick or the start of another, so both are followed */
  private attempts: Attempt[] = [];
  /** Whether it's slowed down since the last of them started */
  private slowed = true;
  private restUntil = 0;
  private settling = false;

  /** Call with each position of the head. Also gives where the head was before the flick */
  add(head: Quaternion, at: number): { flick: Flick; from: Quaternion } | undefined {
    this.recent.push({ head, at });
    while (this.recent[1] && at - this.recent[1].at >= SPEED_MS) this.recent.shift();
    const before = this.recent[0];
    if (!before || at === before.at) return undefined;
    const speed = angleBetween(before.head, head) / DEGREES / ((at - before.at) / 1000);
    this.movingMs += Math.min(LONGEST_FRAME_MS, at - this.lastAt);
    this.lastAt = at;
    const stayed = !this.rest || angleBetween(this.rest.head, head) < SWAY * DEGREES;
    const slow = speed < STILL / 2;
    const resting = slow && (stayed || this.wasSlow);
    this.wasSlow = slow;
    if (resting) {
      this.rest = before;
      this.movingMs = 0;
    }

    if (this.settling) {
      if (speed < STILL && at > this.restUntil) this.settling = false;
      return undefined;
    }
    if (resting) this.slowed = true;
    if (speed >= NOD.fast && this.slowed) {
      this.slowed = false;
      const { head: start } = this.rest && this.movingMs <= STARTED_MS ? this.rest : before;
      // Timed from when it got fast, or looking somewhere slowly would be given up on in time to miss a flick after it
      this.attempts.push({ from: { head: start, at: before.at }, furthest: { left: 0, up: 0, size: 0 }, fastest: 0 });
    }

    const unfinished: Attempt[] = [];
    let gaveUp = false;
    for (const attempt of this.attempts) {
      const result = this.follow(attempt, head, at, speed);
      if (result === "going") unfinished.push(attempt);
      else if (result === "no") gaveUp = true;
      else if (result !== "paused") {
        this.settle(at);
        return result === "crooked" ? undefined : { flick: result, from: attempt.from.head };
      }
    }
    this.attempts = unfinished;
    // Starting again in the middle of a movement would mistake its way back for a flick. Once it has slowed, it's over
    if (gaveUp && !unfinished.length && !this.slowed) this.settle(at);
    return undefined;
  }

  /** "crooked" comes back like a flick, but went neither to the side nor up and down, or too slowly */
  private follow(
    attempt: Attempt,
    head: Quaternion,
    at: number,
    speed: number,
  ): Flick | "going" | "paused" | "no" | "crooked" {
    if (speed > STILL / 2) attempt.stillSince = undefined;
    else attempt.stillSince ??= at;
    if (attempt.stillSince !== undefined && at - attempt.stillSince >= PAUSE_MS) return "paused";

    attempt.fastest = Math.max(attempt.fastest, speed);
    const { left, up } = offsetFrom(attempt.from.head, head);
    const size = Math.hypot(left, up);
    if (size > attempt.furthest.size) attempt.furthest = { left, up, size };
    const { furthest } = attempt;
    const [across, along] = [Math.abs(furthest.left), Math.abs(furthest.up)];
    const rules = along > across ? NOD : SIDEWAYS;
    if (at - attempt.from.at > rules.longestMs || size > MOST) return "no";
    if (furthest.size < rules.least || size > furthest.size * (1 - rules.comeBack)) return "going";

    const [main, other] = along > across ? [along, across] : [across, along];
    if (attempt.fastest < rules.fast || main < other * rules.straight) return "crooked";
    if (rules === NOD) return "nod";
    return furthest.left > 0 ? "left" : "right";
  }

  private settle(at: number): void {
    this.attempts = [];
    this.slowed = true;
    this.settling = true;
    this.restUntil = at + REST_MS;
  }
}
