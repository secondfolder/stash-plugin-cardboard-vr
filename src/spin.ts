import { aboutX, DEGREES, forward, inverse, multiply, type Quaternion } from "./quaternion.ts";

/** Facing further up than this is leaning back or lying down */
const LEANING_BACK = 35 * DEGREES;
/** Facing further down than this, there's no telling a turn from a tilt by gravity */
const STRAIGHT_DOWN = -70 * DEGREES;
/** The same, for where the head goes on to, as how much of the view's own up is still up */
const ENOUGH = 0.3;

/**
 * How far the head's tilted towards a shoulder, as seen from upright. Anticlockwise is above 0.
 *
 * Turning while looking down isn't tilting, however it looks compared with where the head was before. So it goes by what's
 * level, and not by how far it is from another rotation.
 */
function tiltOf([x, y, z, w]: Quaternion): number | undefined {
  const [rightUp, upUp] = [2 * (x * y + w * z), 1 - 2 * (x * x + z * z)];
  return Math.hypot(rightUp, upUp) < ENOUGH ? undefined : Math.atan2(rightUp, upUp);
}

/** How far the head's been tilted since something was put in front of it, so that can stay the same way up as the view */
export class Spin {
  /** What counts as upright: gravity does, unless the viewer's leaning back, whose head turns about their own neck */
  private readonly upright: Quaternion;
  private readonly before: number;
  private tilted = 0;

  constructor(head: Quaternion) {
    const up = Math.asin(Math.max(-1, Math.min(1, forward(head)[1])));
    this.upright = up > LEANING_BACK || up < STRAIGHT_DOWN ? inverse(head) : aboutX(0);
    this.before = tiltOf(multiply(this.upright, head)) ?? 0;
  }

  /** @returns The angle. While there's no telling, it stays as it was */
  since(head: Quaternion): number {
    const tilt = tiltOf(multiply(this.upright, head));
    if (tilt !== undefined) this.tilted = tilt - this.before;
    return this.tilted;
  }
}
