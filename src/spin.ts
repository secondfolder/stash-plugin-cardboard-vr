import { aboutZ, DEGREES, inverse, multiply, type Quaternion, rollOf } from "./quaternion.ts";

/** Looking around what's shown tilts the head by about this much, which mustn't make it wobble */
const IGNORED = 8 * DEGREES;
/** Once it's turning, it stops this close */
const CLOSE_ENOUGH = 0.5 * DEGREES;
const EASE_MS = 120;
/** From further away than this there's no telling which way up it should be */
const TOO_FAR_ROUND = 90 * DEGREES;

/** Keeps something that hangs in front of the video the right way up as the phone's spun, like a wheel */
export class Spin {
  private turning = false;
  private lastAt = 0;

  /**
   * Call for every frame it's shown
   *
   * @param facing Where the camera faced when it was put there, turned by as much as this has turned it since
   * @returns The same, turned further if it has to be
   */
  follow(facing: Quaternion, camera: Quaternion, now: number): Quaternion {
    const elapsed = Math.min(50, now - this.lastAt);
    this.lastAt = now;
    const apart = multiply(inverse(facing), camera);
    // The part of it that isn't roll
    const away = 2 * Math.acos(Math.min(1, Math.hypot(apart[2], apart[3])));
    if (away > TOO_FAR_ROUND) return facing;
    const roll = rollOf(apart);
    if (Math.abs(roll) > IGNORED) this.turning = true;
    else if (Math.abs(roll) < CLOSE_ENOUGH) this.turning = false;
    if (!this.turning) return facing;
    return multiply(facing, aboutZ(roll * (1 - Math.exp(-elapsed / EASE_MS))));
  }
}
