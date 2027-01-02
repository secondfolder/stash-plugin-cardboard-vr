import { Panel } from "./panel.ts";
import { DEGREES, type Quaternion } from "./quaternion.ts";
import type { ThreeParts } from "./three-parts.ts";
import type { Vr } from "./vr-internals.ts";

/** Most of the time it's loaded before this, and it'd only be a flash */
const AFTER_MS = 1500;
const TURN_MS = 1000;
const PX = 160;
const DEGREES_WIDE = 7;

const isLoading = (video: HTMLVideoElement) =>
  !video.error &&
  (video.seeking || (!video.paused && !video.ended && video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA));

/** Goes round in the middle of the view while the video's taking a while to load */
export class Spinner {
  private readonly panel: Panel;
  private since?: number;
  /** Whether it's taking a while, even if that isn't shown */
  slow = false;

  constructor(parts: ThreeParts, vr: Vr, order: number) {
    this.panel = new Panel(parts, vr, PX, PX, DEGREES_WIDE, order);
    const { context } = this.panel;
    const arc = (from: number, to: number, colour: string, width: number) => {
      context.beginPath();
      context.arc(PX / 2, PX / 2, PX * 0.38, from, to);
      context.strokeStyle = colour;
      context.lineWidth = width;
      context.stroke();
    };
    context.lineCap = "round";
    // Dark behind it, for bright videos
    arc(0, 2 * Math.PI, "rgb(0 0 0 / 50%)", PX * 0.16);
    arc(0, Math.PI / 2, "white", PX * 0.09);
    this.panel.drawn();
  }

  /**
   * Call for every frame
   *
   * @param hidden Whether there's something else there
   */
  frame(video: HTMLVideoElement | null, hidden: boolean, camera: Quaternion, distance: number, now: number): void {
    if (video && isLoading(video)) this.since ??= now;
    else this.since = undefined;
    this.slow = this.since !== undefined && now - this.since > AFTER_MS;
    this.panel.visible = !hidden && this.slow;
    if (!this.panel.visible) return;
    this.panel.distance = distance;
    this.panel.place(camera);
    this.panel.spin((-360 * DEGREES * (now % TURN_MS)) / TURN_MS);
  }

  stop(): void {
    this.since = undefined;
    this.slow = false;
    this.panel.visible = false;
  }
}
