import { aboutX, DEGREES, multiply, offsetFrom, type Quaternion, toward } from "./quaternion.ts";

/** Long enough not to be a jump */
const EASE_MS = 350;

/** Keeps the view from turning sideways with the head for a while, such as when that's being used for something else */
export class StillView {
  private ahead?: Quaternion;
  /** How far it's got to being still, from 0 to 1 */
  private still = 0;
  private lastAt = 0;
  private held = false;

  /** @param ahead Where the head was facing when the view was straight ahead */
  hold(ahead: Quaternion): void {
    this.ahead = ahead;
    this.held = true;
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
  look(head: Quaternion, now: number): Quaternion {
    const elapsed = Math.min(50, now - this.lastAt) / EASE_MS;
    this.lastAt = now;
    if (!this.ahead) return head;
    this.still = Math.max(0, Math.min(1, this.still + (this.held ? elapsed : -elapsed)));
    const ahead = multiply(this.ahead, aboutX(offsetFrom(this.ahead, head).up * DEGREES));
    if (!this.held && this.still === 0) this.ahead = undefined;
    return toward(head, ahead, this.still * this.still * (3 - 2 * this.still));
  }
}
