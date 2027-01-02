import {
  aboutX,
  aboutY,
  aboutZ,
  angleApart,
  angleBetween,
  DEGREES,
  forward,
  inverse,
  levelOf,
  multiply,
  type Quaternion,
  toward,
  type Vector,
} from "./quaternion.ts";

/** How far the view reaches above where it's facing, in degrees, and how far the video's edge is from its middle */
export type Reach = { up: number; edge?: number };
/** What's being brought round to the front, and where the front is, both as ways to look in the video */
export type Drifting = {
  at: Vector;
  to: Vector;
  /** Whether it's still being looked at. If not it's slowing down, and stops for good unless that changes */
  followed: boolean;
};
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

/** How long the view takes to go from where it was held to where it's let go */
const LET_GO_MS = 300;

/** Facing further up or down than this, in degrees, "level" says little about which way up the viewer is */
const OVERHEAD = 60;
/**
 * Leaning more than this is lying down, and the video turns to suit. It takes more the further up or down the head faces,
 * as looking aside while leaning back leans the head too
 */
const LYING = 35;
const LYING_PER_DEGREE_UP = 0.9;
/** Without leaning any further than this meanwhile, or it'd turn halfway through lying down, and not far enough */
const LYING_STILL = 5;
const LYING_FOR_MS = 500;
const TURN_MS = 600;
/** After turning, this close to level is taken as level */
const NEARLY_LEVEL = 15;

/** Looking within this much of one spot, in degrees, for so long, brings it round to the front if it's this far aside */
const SAME_SPOT = 5;
const DRIFT_AFTER_MS = 4000;
const DRIFT_FROM = 10;
/** How fast it gets, in degrees a second, and how much faster each second */
const DRIFT_SPEED = 3.5;
const DRIFT_GAIN = 2;
const DRIFTED = 0.2;
/** Looking any further than this from what's drifting slows it down by so much each second, until it stops for good */
export const FOLLOWED_WITHIN = 5;
const DRIFT_BRAKE = 2.5;

const AHEAD: Quaternion = [0, 0, 0, 1];
const within = (value: number, most: number) => Math.max(-most, Math.min(most, value));
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
const smooth = (part: number) => part * part * (3 - 2 * part);

/** The viewer's straight ahead, and which way is up for them. `frame` is what the video's heading and tilt go by */
type Placed = { base: Quaternion; frame: Quaternion };

/**
 * Turns where the head is facing into where the camera should: the same turn, seen from wherever the video's centre is.
 *
 * It keeps the viewer's own straight ahead and up, the base, apart from which part of the video is there. So either can
 * change without the other, and the video can be overhead or on its side.
 *
 * Looking past the edge of a 180° video drags the video along, so its centre can be moved by looking.
 */
export class HeadTracker {
  private placed: Placed = { base: AHEAD, frame: AHEAD };
  /** Where the video's centre is from the frame: its heading, and how far it's tilted up */
  private heading = 0;
  private tilt = 0;
  private last?: Quaternion;
  private recent: { head: Quaternion; at: number }[] = [];
  private fastAt = -Infinity;
  /** What the camera's held at, while the video goes along with the head */
  private held?: Quaternion;
  /** What the camera was held at until just now */
  private letGoFrom?: { camera: Quaternion; since?: number; part: number };
  private lying?: { lean: number; since: number };
  private turning?: { from: Placed; to: Placed; since: number };
  /** The spot in the video that's being looked at */
  private spot?: { at: Vector; since: number; speed?: number; followed?: boolean };
  private lastFrameAt = 0;

  /** The viewer's straight ahead, and which way is up for them */
  get base(): Quaternion {
    return this.placed.base;
  }

  /** Puts the video's centre straight ahead, level with the ground */
  recentre(head: Quaternion): void {
    const [x, y, z] = forward(head);
    // Looking almost straight up or down, there's no telling which way is ahead
    const base = Math.abs(y) < 0.95 ? aboutY(Math.atan2(-x, -z)) : aboutY(levelOf(this.base).left);
    this.held = undefined;
    this.letGoFrom = undefined;
    this.place({ base, frame: base }, 0);
  }

  /** Each video starts with its own centre ahead. Which way that is for the viewer hasn't changed */
  startAfresh(): void {
    this.held = undefined;
    this.letGoFrom = undefined;
    const base = this.turning?.to.base ?? this.base;
    this.place({ base, frame: base }, 0);
  }

  /** Has the video go along with the head, so that what's being looked at stays there */
  hold(head: Quaternion): void {
    this.held = this.camera(head);
  }

  /** Leaves what was held where the head now faces, which is what's straight ahead for the viewer from now on */
  letGo(head: Quaternion): void {
    if (!this.held) return;
    const { left, up } = levelOf(this.held);
    const { level, lean, up: headUp } = levelOf(head);
    // A small lean is only how they're sitting. Lying down, or looking overhead, it's which way up they are
    const isUpright = Math.abs(headUp) <= OVERHEAD * DEGREES && Math.abs(lean) <= LYING * DEGREES;
    const base = isUpright ? level : head;
    this.place({ base, frame: multiply(base, aboutX(-up)) }, -left);
    this.stopHolding();
  }

  /** Goes back to how it was before it was held */
  cancelHold(): void {
    if (this.held) this.stopHolding();
  }

  private stopHolding(): void {
    if (this.held) this.letGoFrom = { camera: this.held, part: 0 };
    this.held = undefined;
    this.last = undefined;
    this.recent = [];
  }

  private place(placed: Placed, heading: number): void {
    this.placed = placed;
    this.heading = heading;
    this.tilt = 0;
    this.last = undefined;
    this.recent = [];
    this.turning = undefined;
    this.lying = undefined;
    this.spot = undefined;
  }

  /**
   * Call once for each frame, before the rest
   *
   * @param busy Whether the head's being used for something else, such as the menu
   * @param drifts Whether what's looked at for a while comes round to the front
   */
  frame(head: Quaternion, now: number, busy: boolean, drifts: boolean): void {
    const elapsed = Math.min(50, now - this.lastFrameAt);
    this.lastFrameAt = now;
    if (this.letGoFrom) {
      this.letGoFrom.since ??= now;
      this.letGoFrom.part = (now - this.letGoFrom.since) / LET_GO_MS;
      if (this.letGoFrom.part >= 1) this.letGoFrom = undefined;
    }
    if (this.turning) {
      const { from, to, since } = this.turning;
      const part = smooth(Math.min(1, (now - since) / TURN_MS));
      const between = (which: keyof Placed) => toward(from[which], to[which], part);
      this.placed = part === 1 ? to : { base: between("base"), frame: between("frame") };
      if (part === 1) this.turning = undefined;
    }
    if (busy || this.held || this.turning) {
      this.lying = undefined;
      this.spot = undefined;
      return;
    }
    this.turnIfLying(head, now);
    if (drifts && !this.turning) this.drift(head, now, elapsed);
    else this.spot = undefined;
  }

  /** Turns the video to match a head that's lying on its side, about where it's looking, and back once it's not */
  private turnIfLying(head: Quaternion, now: number): void {
    const { up, lean } = levelOf(multiply(inverse(this.base), head));
    const most = (LYING + (LYING_PER_DEGREE_UP * Math.abs(up)) / DEGREES) * DEGREES;
    if (Math.abs(up) > OVERHEAD * DEGREES || Math.abs(lean) < most) {
      this.lying = undefined;
      return;
    }
    if (!this.lying || Math.abs(wrap(lean - this.lying.lean)) > LYING_STILL * DEGREES)
      this.lying = { lean, since: now };
    if (now - this.lying.since < LYING_FOR_MS) return;
    this.lying = undefined;
    let turn = multiply(multiply(head, aboutZ(lean)), inverse(head));
    const base = multiply(turn, this.base);
    const { level, lean: left, up: baseUp } = levelOf(base);
    if (Math.abs(left) < NEARLY_LEVEL * DEGREES && Math.abs(baseUp) < OVERHEAD * DEGREES) {
      turn = multiply(multiply(level, inverse(base)), turn);
    }
    const from = this.placed;
    this.turning = {
      from,
      to: { base: multiply(turn, from.base), frame: multiply(turn, from.frame) },
      since: now,
    };
  }

  /** What's coming round to the front, and where the front is, both as ways to look in the video */
  get drifting(): Drifting | undefined {
    if (this.spot?.speed === undefined) return undefined;
    const centre = multiply(this.placed.frame, this.offset);
    return {
      at: this.spot.at,
      to: forward(multiply(inverse(centre), this.base)),
      followed: this.spot.followed ?? true,
    };
  }

  /** Brings what's being looked at round to the front, once it's been looked at for a while */
  private drift(head: Quaternion, now: number, elapsed: number): void {
    const centre = multiply(this.placed.frame, this.offset);
    const at = forward(multiply(inverse(centre), head));
    const isMoving = this.spot?.speed !== undefined;
    if (!this.spot || (!isMoving && angleApart(this.spot.at, at) > SAME_SPOT * DEGREES)) this.spot = { at, since: now };
    if (this.spot.speed === undefined) {
      const aside = angleApart(forward(head), forward(this.base));
      if (now - this.spot.since < DRIFT_AFTER_MS || aside < DRIFT_FROM * DEGREES) return;
      this.spot = { at, since: now, speed: 0 };
    }
    const [x, y, z] = this.spot.at;
    const heading = -Math.atan2(-x, -z);
    // The same as recentring there would do, so that going back and forth doesn't leave it slanted
    const frame = multiply(this.base, aboutX(-Math.asin(within(y, 1))));
    const target = multiply(frame, aboutY(heading));
    const left = angleBetween(centre, target);
    if (left < DRIFTED * DEGREES) {
      this.spot = undefined;
      return;
    }
    this.spot.followed = angleApart(this.spot.at, at) <= FOLLOWED_WITHIN * DEGREES;
    const change = ((this.spot.followed ? DRIFT_GAIN : -DRIFT_BRAKE) * elapsed) / 1000;
    const speed = Math.min(DRIFT_SPEED, (this.spot.speed ?? 0) + change, DRIFTED + left / DEGREES);
    if (speed <= 0) {
      this.spot = undefined;
      return;
    }
    this.spot.speed = speed;
    const part = Math.min(1, (speed * DEGREES * elapsed) / 1000 / left);
    this.heading += wrap(heading - this.heading) * part;
    this.tilt *= 1 - part;
    const moved = multiply(toward(centre, target, part), inverse(this.offset));
    this.placed = { base: this.base, frame: moved };
  }

  /** Where the video's centre is, from the frame */
  private get offset(): Quaternion {
    return multiply(aboutY(this.heading), aboutX(this.tilt));
  }

  /** @param reach Given if the video has edges to drag */
  camera(head: Quaternion, reach?: Reach): Quaternion {
    if (this.held) return this.held;
    const seen = multiply(inverse(this.placed.frame), head);
    if (reach) this.drag(seen, reach);
    const camera = multiply(inverse(this.offset), seen);
    return this.letGoFrom ? toward(this.letGoFrom.camera, camera, smooth(this.letGoFrom.part)) : camera;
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

    const seen = multiply(inverse(this.placed.frame), head);
    const [x, y, z] = forward(multiply(aboutY(-this.heading), seen));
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
   * Sideways and down, it starts once the middle of the view reaches the edge. Up, once the edge comes into view, as
   * that's further than is comfortable to look.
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
    const { edge: edgeAt = 90 } = reach;
    const start = Math.max(10, Math.min(90, edgeAt - reach.up));
    const highest = Math.sin((start + (90 - start) * fade) * DEGREES);
    // That can be over 90° away, if it's been dragged up, and at any height to the side of it
    const lowest = (edgeAt + (180 - edgeAt) * fade) * DEGREES;
    let tilt = this.tilt;
    if (wrap(pitch - this.tilt) < -lowest) tilt = pitch + lowest;
    else if (up > highest) tilt = pitch - Math.asin(highest / inPlane);
    this.tilt = within(this.tilt + within(wrap(tilt - this.tilt), most), MAX_TILT);

    // Sideways: turn it about the vertical. Which way is meaningless when looking almost straight up or down
    const level = Math.hypot(x, z);
    if (level < 0.4) return;
    const turn = Math.atan2(-x, -z);
    const across = (Math.cos(edgeAt * DEGREES) - y * Math.sin(this.tilt)) / (level * Math.cos(this.tilt));
    const edge = Math.acos(within(across, 1));
    if (Math.abs(turn) > edge) this.heading += within(turn - Math.sign(turn) * edge, most / level);
  }
}
