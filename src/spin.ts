import { aboutX, DEGREES, forward, inverse, multiply, type Quaternion } from "./quaternion.ts";

/** Facing further up than this is either looking up or leaning back, and there's no telling which */
const LEANING_BACK = 35 * DEGREES;
/** Facing further up than this is lying down */
const LYING_DOWN = 60 * DEGREES;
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
  /**
   * What can count as upright. Gravity does, unless the viewer's lying down, as their head turns about their own neck. For
   * one who may be leaning back both do, and only what they agree on is a tilt
   */
  private readonly uprights: { upright: Quaternion; before: number }[];
  private tilted = 0;

  constructor(head: Quaternion) {
    const up = Math.asin(Math.max(-1, Math.min(1, forward(head)[1])));
    const [gravity, neck] = [aboutX(0), inverse(head)];
    const either = up > LEANING_BACK ? [gravity, neck] : [gravity];
    const uprights = up > LYING_DOWN || up < STRAIGHT_DOWN ? [neck] : either;
    this.uprights = uprights.map((upright) => ({ upright, before: tiltOf(multiply(upright, head)) ?? 0 }));
  }

  /** @returns The angle. While there's no telling, it stays as it was */
  since(head: Quaternion): number {
    const tilts = this.uprights.map(({ upright, before }) => {
      const tilt = tiltOf(multiply(upright, head));
      return tilt === undefined ? undefined : tilt - before;
    });
    const [one, other = one] = tilts;
    if (one === undefined || other === undefined) return this.tilted;
    const agreed = Math.min(Math.abs(one), Math.abs(other));
    this.tilted = one * other > 0 ? Math.sign(one) * agreed : 0;
    return this.tilted;
  }
}
