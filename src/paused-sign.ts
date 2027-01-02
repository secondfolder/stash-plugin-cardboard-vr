import { Panel } from "./panel.ts";
import type { Quaternion } from "./quaternion.ts";
import type { ThreeParts } from "./three-parts.ts";
import type { Vr } from "./vr-internals.ts";

/** Videos pause for a moment as they change */
const AFTER_MS = 700;
const PX = 160;
const DEGREES_WIDE = 6;
/** Out of the way of what's being looked at, as it may have been paused to look at something. In degrees */
const BELOW = 14;
const DIM = 0.6;

/** Shows that the video's paused, when there's nothing else to tell */
export class PausedSign {
  private readonly panel: Panel;
  private since?: number;

  constructor(parts: ThreeParts, vr: Vr, order: number) {
    this.panel = new Panel(parts, vr, PX, PX, DEGREES_WIDE, order);
    this.panel.opacity = DIM;
    const { context } = this.panel;
    // Dark behind it, for bright videos
    context.fillStyle = "rgb(0 0 0 / 60%)";
    context.beginPath();
    context.arc(PX / 2, PX / 2, PX / 2, 0, 2 * Math.PI);
    context.fill();
    context.fillStyle = "white";
    for (const x of [0.32, 0.56]) context.fillRect(PX * x, PX * 0.28, PX * 0.12, PX * 0.44);
    this.panel.drawn();
  }

  /**
   * Call for every frame
   *
   * @param hidden Whether there's something else there
   */
  frame(paused: boolean, hidden: boolean, camera: Quaternion, distance: number, now: number): void {
    if (paused) this.since ??= now;
    else this.since = undefined;
    this.panel.visible = !hidden && this.since !== undefined && now - this.since > AFTER_MS;
    if (!this.panel.visible) return;
    this.panel.distance = distance;
    this.panel.place(camera, BELOW);
  }

  stop(): void {
    this.since = undefined;
    this.panel.visible = false;
  }
}
