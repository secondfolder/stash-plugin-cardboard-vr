import { Panel } from "./panel.ts";
import { aboutX, aboutY, forward, inverse, multiply, type Quaternion, type Vector } from "./quaternion.ts";
import type { ThreeParts } from "./three-parts.ts";
import type { Vr } from "./vr-internals.ts";

/** What's being brought round to the front, and where the front is, both as ways to look in the video */
export type Drifting = { at: Vector; to: Vector };

const PX = 320;
const DEGREES_WIDE = 16;
/** It's over what's being watched, so there isn't much of it */
const OPACITY = 0.75;
const FADE_MS = 400;
/** The arrows brighten one after another, all of them in this long */
const SWEEP_MS = 1200;
const ARROWS = 3;

const facing = ([x, y, z]: Vector): Quaternion =>
  multiply(aboutY(Math.atan2(-x, -z)), aboutX(Math.asin(Math.max(-1, Math.min(1, y)))));

/** Rings what's drifting round to the front, for the viewer to follow, with arrows for which way it's going */
export class DriftSign {
  private readonly panel: Panel;
  private shown = 0;
  private lastAt = 0;
  private step = -1;
  private last?: Drifting;

  constructor(parts: ThreeParts, vr: Vr, order: number) {
    this.panel = new Panel(parts, vr, PX, PX, DEGREES_WIDE, order);
  }

  /** Call for every frame */
  frame(drifting: Drifting | undefined, hidden: boolean, distance: number, now: number): void {
    const elapsed = Math.min(50, now - this.lastAt);
    this.lastAt = now;
    if (drifting) this.last = drifting;
    const fades = drifting ? elapsed : -elapsed;
    this.shown = hidden ? 0 : Math.max(0, Math.min(1, this.shown + fades / FADE_MS));
    this.panel.visible = this.shown > 0;
    if (!this.last || !this.shown) return;
    const at = facing(this.last.at);
    const [x, y] = forward(multiply(inverse(at), facing(this.last.to)));
    this.panel.opacity = this.shown * OPACITY;
    this.panel.distance = distance;
    this.panel.place(at);
    this.panel.spin(Math.atan2(y, x));
    this.draw(Math.floor(((now % SWEEP_MS) / SWEEP_MS) * (ARROWS + 1)));
  }

  /** With the arrows pointing right */
  private draw(step: number): void {
    if (step === this.step) return;
    this.step = step;
    const { context } = this.panel;
    context.clearRect(0, 0, PX, PX);
    context.lineCap = "round";
    context.lineJoin = "round";
    // Dark behind it, for bright videos
    for (const [width, isBehind] of [
      [15, true],
      [8, false],
    ] as const) {
      const colour = (alpha: number) =>
        isBehind ? `rgb(0 0 0 / ${alpha * 60}%)` : `rgb(255 255 255 / ${alpha * 100}%)`;
      context.lineWidth = width;
      context.strokeStyle = colour(1);
      context.beginPath();
      context.arc(PX / 2, PX / 2, PX * 0.24, 0, 2 * Math.PI);
      context.stroke();
      for (let i = 0; i < ARROWS; i++) {
        const left = PX * (0.79 + i * 0.06);
        context.strokeStyle = colour(i === step ? 1 : 0.4);
        context.beginPath();
        context.moveTo(left, PX * 0.45);
        context.lineTo(left + PX * 0.045, PX / 2);
        context.lineTo(left, PX * 0.55);
        context.stroke();
      }
    }
    this.panel.drawn();
  }

  stop(): void {
    this.shown = 0;
    this.panel.visible = false;
  }
}
