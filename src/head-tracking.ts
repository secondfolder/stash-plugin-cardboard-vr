import { aboutX, aboutY, angleBetween, DEGREES, forward, multiply, type Quaternion } from "./quaternion.ts";

/** How far the view reaches above and below where it's facing, in degrees */
export type Reach = { up: number; down: number };
/** How far a screen's edges are from its middle, in degrees */
export type Edges = { side: number; top: number };

const MAX_TILT = 85 * DEGREES;
/** The video never moves much further than the head did, so it can't jump when looking overhead */
const MOST_PER_MOVE = 1.5;
/** Up and down dragging fades out between these angles from the video's centre */
const FADE_FROM = 20;
const FADE_TO = 60;

/**
 * A screen's edges are close enough for a flick or a nod to go past them. So it stays put while the head turns faster than
 * this, in degrees a second, and until it's been slower for a while. Then it catches up.
 */
const FAST = 45;
const CALM_MS = 150;
/** Speeds are measured over this long, as single steps are uneven */
const SPEED_MS = 45;
const BREAK_MS = 250;
/** How quickly it catches up: most of the way in this long, but no faster than this, in degrees a second */
const CATCH_UP_MS = 120;
const CATCH_UP_SPEED = 90;

const within = (value: number, most: number) => Math.max(-most, Math.min(most, value));
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

/**
 * Turns where the head is facing into where the camera should: the same turn, seen from wherever the video's centre is.
 *
 * Looking past the edge of a 180° video drags the video along, so its centre can be moved by looking.
 */
export class HeadTracker {
  /** Where the video's centre is: its heading, and how far it's tilted up */
  private heading = 0;
  private tilt = 0;
  private last?: Quaternion;
  private recent: { head: Quaternion; at: number }[] = [];
  private fastAt = -Infinity;

  /** Puts the video's centre straight ahead. Level, or wherever the head is facing, for lying down */
  recentre(head: Quaternion, level = true): void {
    this.last = undefined;
    this.recent = [];
    const [x, y, z] = forward(head);
    this.tilt = level ? 0 : within(Math.asin(within(y, 1)), MAX_TILT);
    // Looking almost straight up or down, there's no telling which way is ahead
    if (Math.abs(y) < 0.95) this.heading = Math.atan2(-x, -z);
  }

  /** @param reach Given if the video has edges to drag */
  camera(head: Quaternion, reach?: Reach): Quaternion {
    if (reach) this.drag(head, reach);
    return multiply(aboutX(-this.tilt), multiply(aboutY(-this.heading), head));
  }

  /** Moves a screen along by looking past any of its edges. Call for each frame, before `camera` */
  dragScreen(head: Quaternion, { side, top }: Edges, now: number): void {
    // It isn't called while the menu's open, and what the head did meanwhile doesn't count
    if (now - (this.recent.at(-1)?.at ?? now) > BREAK_MS) this.recent = [];
    const last = this.recent.at(-1) ?? { head, at: now };
    this.recent.push({ head, at: now });
    while (this.recent[1] && now - this.recent[1].at >= SPEED_MS) this.recent.shift();
    const before = this.recent[0] ?? last;
    const turned = angleBetween(before.head, head) / DEGREES;
    if (turned > (FAST * Math.max(1, now - before.at)) / 1000) this.fastAt = now;
    if (now - this.fastAt < CALM_MS) return;

    const elapsed = Math.min(50, now - last.at);
    const moved = MOST_PER_MOVE * angleBetween(last.head, head);
    const catchUp = (by: number) => {
      const eased = Math.min(
        Math.abs(by) * (1 - Math.exp(-elapsed / CATCH_UP_MS)),
        (CATCH_UP_SPEED * DEGREES * elapsed) / 1000,
      );
      return within(by, Math.max(moved, eased));
    };

    const [x, y, z] = forward(multiply(aboutY(-this.heading), head));
    const inPlane = Math.hypot(y, z);
    const pitch = Math.atan2(y, -z);
    const up = Math.asin(within(inPlane * Math.sin(pitch - this.tilt), 1));
    if (Math.abs(up) > top * DEGREES) {
      const tilt = pitch - Math.sign(up) * Math.asin(within(Math.sin(top * DEGREES) / inPlane, 1));
      this.tilt = within(this.tilt + catchUp(wrap(tilt - this.tilt)), MAX_TILT);
    }

    // Which way is meaningless when looking almost straight up or down
    const level = Math.hypot(x, z);
    if (level < 0.4) return;
    const turn = Math.atan2(-x, -z);
    // Where the side edge is at this height, once the screen's been tilted
    const [a, b] = [Math.cos(side * DEGREES), Math.sin(side * DEGREES) * Math.cos(this.tilt)];
    const c = (Math.sin(side * DEGREES) * Math.sin(this.tilt) * y) / level;
    const edge = Math.atan2(b, a) + Math.asin(within(c / Math.hypot(a, b), 1));
    if (Math.abs(turn) > edge) this.heading += catchUp(turn - Math.sign(turn) * edge);
  }

  /**
   * Each step works out exactly where the video must be, so it doesn't creep while the head is still.
   *
   * Sideways, it starts once the middle of the view reaches the edge. Up and down, once the edge comes into view.
   */
  private drag(head: Quaternion, reach: Reach): void {
    const most = MOST_PER_MOVE * (this.last ? angleBetween(this.last, head) : Infinity);
    this.last = head;
    const [x, y, z] = forward(multiply(aboutY(-this.heading), head));

    // Up and down: tilt the video about its own left-right axis. Tilting it while facing its side would only slant it,
    // so allow looking further, up to no limit at all, the further aside the head is
    const inPlane = Math.hypot(y, z);
    const pitch = Math.atan2(y, -z);
    const up = inPlane * Math.sin(pitch - this.tilt);
    const aside = Math.abs(Math.atan2(-x, -z)) / DEGREES;
    const fade = Math.max(0, Math.min(1, (aside - FADE_FROM) / (FADE_TO - FADE_FROM)));
    const limit = (seen: number) => {
      const start = Math.max(90 - seen, 10);
      return Math.sin((start + (90 - start) * fade) * DEGREES);
    };
    let tilt = this.tilt;
    if (up > limit(reach.up)) tilt = pitch - Math.asin(limit(reach.up) / inPlane);
    else if (up < -limit(reach.down)) tilt = pitch + Math.asin(limit(reach.down) / inPlane);
    this.tilt = within(this.tilt + within(wrap(tilt - this.tilt), most), MAX_TILT);

    // Sideways: turn it about the vertical. Which way is meaningless when looking almost straight up or down
    const level = Math.hypot(x, z);
    if (level < 0.4) return;
    const turn = Math.atan2(-x, -z);
    const edge = Math.acos(within((-y / level) * Math.tan(this.tilt), 1));
    if (Math.abs(turn) > edge) this.heading += within(turn - Math.sign(turn) * edge, most / level);
  }
}
