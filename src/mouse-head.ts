import { aboutX, aboutY, DEGREES, multiply, type Quaternion } from "./quaternion.ts";

const DEGREES_PER_PIXEL = 0.15;
const MOST_UP = 85;
/** Any further, in pixels, and it's looking around and not a click */
const CLICK_WITHIN = 5;

/**
 * Stands in for the head on a computer, for trying things out: dragging the picture looks around.
 *
 * The VR library gets none of it, as it would pause the video at each click.
 */
export class MouseHead {
  private left = 0;
  private up = 0;
  private dragging = false;
  private distance = 0;

  /** Where the head would be */
  get head(): Quaternion {
    return multiply(aboutY(this.left * DEGREES), aboutX(this.up * DEGREES));
  }

  /** Call before anything that's to have only the clicks. @returns What stops it */
  start(): () => void {
    const listeners = { mousedown: this.pressed, mousemove: this.moved, mouseup: this.lifted, click: this.clicked };
    for (const [type, listener] of Object.entries(listeners)) {
      window.addEventListener(type, listener as EventListener, { capture: true });
    }
    return () => {
      this.dragging = false;
      for (const [type, listener] of Object.entries(listeners)) {
        window.removeEventListener(type, listener as EventListener, { capture: true });
      }
    };
  }

  private readonly pressed = (event: MouseEvent): void => {
    this.distance = 0;
    if (!(event.target instanceof HTMLCanvasElement)) return;
    event.stopImmediatePropagation();
    this.dragging = event.button === 0;
  };

  private readonly moved = (event: MouseEvent): void => {
    if (!this.dragging) return;
    event.stopImmediatePropagation();
    this.distance += Math.hypot(event.movementX, event.movementY);
    this.left += event.movementX * DEGREES_PER_PIXEL;
    this.up = Math.max(-MOST_UP, Math.min(MOST_UP, this.up + event.movementY * DEGREES_PER_PIXEL));
  };

  private readonly lifted = (event: MouseEvent): void => {
    this.dragging = false;
    if (event.target instanceof HTMLCanvasElement) event.stopImmediatePropagation();
  };

  private readonly clicked = (event: MouseEvent): void => {
    if (this.distance > CLICK_WITHIN && event.target instanceof HTMLCanvasElement) event.stopImmediatePropagation();
  };
}
