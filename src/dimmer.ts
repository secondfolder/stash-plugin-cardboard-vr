import { Panel } from "./panel.ts";
import type { Quaternion } from "./quaternion.ts";
import type { ThreeParts } from "./three-parts.ts";
import type { Vr } from "./vr-internals.ts";

/** How much of the video's light it takes away */
const DARKEST = 0.6;
const FADE_MS = 250;
/** More than any headset shows, in degrees */
const WIDE = 150;
/** It's all one colour */
const PX = 4;
/** It only curves sideways, so it has to be tall to reach as far up and down as it does around */
const TALL = 4 * PX;
/** It's only drawn again for each one */
const STEPS = 20;

/** Darkens the video behind the menu, so that how far away things in it seem doesn't compete with the menu */
export class Dimmer {
  private readonly panel: Panel;
  private dark = 0;
  private step = 0;
  private lastAt = 0;

  constructor(parts: ThreeParts, vr: Vr, order: number) {
    this.panel = new Panel(parts, vr, PX, TALL, WIDE, order);
  }

  /** Call for every frame */
  frame(on: boolean, camera: Quaternion, now: number): void {
    const change = (now - this.lastAt) / FADE_MS;
    this.lastAt = now;
    this.dark = Math.max(0, Math.min(1, this.dark + (on ? change : -change)));
    const step = Math.round(this.dark * STEPS);
    this.panel.visible = step > 0;
    if (!step) {
      this.step = 0;
      return;
    }
    this.panel.place(camera);
    if (step === this.step) return;
    this.step = step;
    const { context } = this.panel;
    context.clearRect(0, 0, PX, TALL);
    context.fillStyle = `rgb(0 0 0 / ${(100 * DARKEST * step) / STEPS}%)`;
    context.fillRect(0, 0, PX, TALL);
    this.panel.drawn();
  }

  /** At once */
  stop(): void {
    this.dark = 0;
    this.panel.visible = false;
  }
}
