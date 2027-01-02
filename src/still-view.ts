import { aboutX, DEGREES, forward, inverse, multiply, offsetFrom, type Quaternion, toward } from "./quaternion.ts";

/** Long enough not to be a jump */
const EASE_MS = 350;

/** Turning the head dips it a little too. This much is ignored for each degree it's turned, up to so many degrees */
const DIP = 0.25;
const MOST_DIP = 8;

const LEVEL: Quaternion = [0, 0, 0, 1];
const elevation = (head: Quaternion) => Math.asin(Math.max(-1, Math.min(1, forward(head)[1]))) / DEGREES;

/**
 * How far the head has been turned to the left, and up, in degrees, without taking turning for looking up or down.
 *
 * A head that's tilted or leaning turns about the vertical, or its own neck, or something in between. About one of them,
 * it goes up or down as the other has it. So only what both agree on counts.
 *
 * @param base Which way is up for the viewer, if it isn't up from the ground, such as when they're lying down
 */
export function turnFrom(ahead: Quaternion, head: Quaternion, base: Quaternion = LEVEL): { left: number; up: number } {
  const { left, up } = offsetFrom(ahead, head);
  const fromBase = inverse(base);
  const aboutBase = elevation(multiply(fromBase, head)) - elevation(multiply(fromBase, ahead));
  const agreed = up * aboutBase > 0 ? Math.min(Math.abs(up), Math.abs(aboutBase)) : 0;
  const dip = Math.min(MOST_DIP, DIP * Math.abs(left));
  return { left, up: Math.sign(up) * Math.max(0, agreed - dip) };
}

/** Keeps the view from turning sideways with the head for a while, such as when that's being used for something else */
export class StillView {
  private ahead?: Quaternion;
  /** How far it's got to being still, from 0 to 1 */
  private still = 0;
  private lastAt = 0;
  private held = false;
  /** Whether looking up and down doesn't count either */
  private whole = false;

  /** @param ahead Where the head was facing when the view was straight ahead */
  hold(ahead: Quaternion): void {
    this.ahead = ahead;
    this.held = true;
    this.whole = false;
  }

  /** Stops the view where it is, whichever way the head goes. That's at once, as it's where the head is already */
  lock(head: Quaternion): void {
    this.ahead = head;
    this.held = true;
    this.whole = true;
    this.still = 1;
  }

  /** The view goes back to following the head */
  release(): void {
    this.held = false;
  }

  /** At once, for when it won't be seen */
  reset(): void {
    this.held = false;
    this.still = 0;
    this.ahead = undefined;
  }

  /** Whether the view isn't quite where the head is */
  get active(): boolean {
    return this.ahead !== undefined;
  }

  /** Where the head should be taken to be facing. Up and down still count, to be able to look at things below */
  look(head: Quaternion, now: number, base?: Quaternion): Quaternion {
    const elapsed = Math.min(50, now - this.lastAt) / EASE_MS;
    this.lastAt = now;
    if (!this.ahead) return head;
    this.still = Math.max(0, Math.min(1, this.still + (this.held ? elapsed : -elapsed)));
    const up = this.whole ? 0 : turnFrom(this.ahead, head, base).up;
    const ahead = multiply(this.ahead, aboutX(up * DEGREES));
    if (!this.held && this.still === 0) this.ahead = undefined;
    return toward(head, ahead, this.still * this.still * (3 - 2 * this.still));
  }
}
