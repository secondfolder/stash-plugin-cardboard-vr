import { aboutX, aboutY, angleBetween, DEGREES, forward, multiply, type Quaternion } from "./quaternion.ts";

/** How far the view reaches above and below where it's facing, in degrees */
export type Reach = { up: number; down: number };

const MAX_TILT = 85 * DEGREES;
/** The video never moves much further than the head did, so it can't jump when looking overhead */
const MOST_PER_MOVE = 1.5;
/** Up and down dragging fades out between these angles from the video's centre */
const FADE_FROM = 20;
const FADE_TO = 60;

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

  /** Puts the video's centre straight ahead. Level, or wherever the head is facing, for lying down */
  recentre(head: Quaternion, level = true): void {
    this.last = undefined;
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
