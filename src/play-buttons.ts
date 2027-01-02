import { Stare } from "./menu.ts";
import { Panel } from "./panel.ts";
import { aboutX, aboutY, aboutZ, DEGREES, forward, multiply, type Quaternion } from "./quaternion.ts";
import type { ThreeParts } from "./three-parts.ts";
import type { Vr } from "./vr-internals.ts";

/** Videos pause for a moment as they change */
const AFTER_MS = 700;
const PX = 192;
const DEGREES_WIDE = 9;
/** Out of the way of what's being looked at, as it may have been paused to look at something. In degrees */
const BELOW = 20;
const DIM = 0.6;
const STARE_MS = 1000;
/** Working out how far away one should seem takes a while, so they're done one at a time. All of them fit in AFTER_MS */
const MEASURE_EVERY_MS = 50;
/** Looking this near to a button shows where that is exactly, as a part of the button's width from its middle */
const NEAR = 1.2;

/** From one corner of a 20-sided shape to the next. Its 12 are evenly spread, with nowhere over 38° from one */
const APART = Math.atan(2) / DEGREES;
/** How to turn from the first of them to each */
const AROUND: Quaternion[] = [
  aboutX(0),
  ...[0, 1, 2, 3, 4].map((i) => multiply(aboutZ(72 * i * DEGREES), aboutX(APART * DEGREES))),
  ...[0, 1, 2, 3, 4].map((i) => multiply(aboutZ((72 * i + 36) * DEGREES), aboutX((180 - APART) * DEGREES))),
  aboutX(Math.PI),
];

/** Where to put the buttons for someone looking there, each of them upright */
export function spreadFrom(camera: Quaternion): Quaternion[] {
  const first = multiply(camera, aboutX(-BELOW * DEGREES));
  return AROUND.map((turn) => {
    const [x, y, z] = forward(multiply(first, turn));
    return multiply(aboutY(Math.atan2(-x, -z)), aboutX(Math.asin(Math.max(-1, Math.min(1, y)))));
  });
}

type Frame = {
  paused: boolean;
  /** Whether there's something else there */
  hidden: boolean;
  camera: Quaternion;
  /** Where the viewer's really looking, if that's at something else for now, such as the menu */
  lookedFrom?: Quaternion;
  /** Where the video's paused. What's there is only known once it isn't on its way */
  time: number;
  seeking: boolean;
  /** How far away what's there seems */
  distanceAt: (camera: Quaternion) => number;
  now: number;
};
/** @property progress How far through staring at a button it is, if the viewer's looking at one or near it */
type Looked = { progress?: number; chosen: boolean };

/**
 * Buttons for playing a paused video, all around it. They stay put in it, and are far enough apart that there's about one
 * in view wherever the viewer looks.
 *
 * Where each goes, and how far away it seems, is worked out before they show. Any later, and they'd jump
 */
export class PlayButtons {
  private readonly panels: Panel[];
  private places: Quaternion[] = [];
  private since?: number;
  private stare = new Stare<number>(STARE_MS);
  private nearest = 0;
  /** How many have been put as far away as what they're over */
  private measured = 0;
  private measuredAt = 0;
  private time = 0;

  constructor(parts: ThreeParts, vr: Vr, order: number) {
    this.panels = AROUND.map(() => new Panel(parts, vr, PX, PX, DEGREES_WIDE, order));
    for (const panel of this.panels) {
      const { context } = panel;
      // Dark behind it, for bright videos
      context.fillStyle = "rgb(0 0 0 / 65%)";
      context.beginPath();
      context.arc(PX / 2, PX / 2, PX / 2, 0, 2 * Math.PI);
      context.fill();
      context.fillStyle = "white";
      context.beginPath();
      context.moveTo(PX * 0.38, PX * 0.27);
      context.lineTo(PX * 0.38, PX * 0.73);
      context.lineTo(PX * 0.76, PX * 0.5);
      context.fill();
      panel.drawn();
    }
  }

  /** Call for every frame */
  frame({ paused, hidden, camera, lookedFrom = camera, time, seeking, distanceAt, now }: Frame): Looked {
    if (!paused) {
      this.stop();
      return { chosen: false };
    }
    if (this.since === undefined) {
      this.since = now;
      this.places = spreadFrom(lookedFrom);
      this.measured = 0;
    }
    if (time !== this.time) this.measured = 0;
    this.time = time;
    const isMeasured = this.measured === this.panels.length;
    if (!isMeasured && !seeking && now - this.measuredAt >= MEASURE_EVERY_MS) this.measure(distanceAt, now);
    const shows = !hidden && isMeasured && now - this.since > AFTER_MS;
    // Whatever's under the gaze as they come up wasn't chosen
    if (shows && !this.visible) this.stare.hold();
    this.visible = shows;
    if (!shows) return { chosen: false };
    return this.look(camera, now);
  }

  private measure(distanceAt: Frame["distanceAt"], now: number): void {
    const panel = this.panels[this.measured];
    const place = this.places[this.measured];
    if (panel && place) {
      panel.distance = distanceAt(place);
      panel.place(place);
    }
    this.measured++;
    this.measuredAt = now;
  }

  private look(camera: Quaternion, now: number): Looked {
    const offs = this.panels.map((each) => {
      const at = each.lookedAt(camera);
      return at ? Math.hypot(at.x - PX / 2, at.y - PX / 2) / PX : Infinity;
    });
    const off = Math.min(...offs);
    this.nearest = offs.indexOf(off);
    const isOn = off < 0.5;
    for (const [i, panel] of this.panels.entries()) panel.opacity = isOn && i === this.nearest ? 1 : DIM;
    const { progress, chosen } = this.stare.look(isOn ? this.nearest : undefined, now);
    return { progress: off < NEAR ? progress : undefined, chosen };
  }

  /** Whether it's one of them that's there, or in one eye's picture if that's given. See `Panel.lookedAt` */
  isAt(camera: Quaternion, eye?: { right: number; head: Quaternion }): boolean {
    if (!this.visible) return false;
    return this.panels.some((panel) => {
      const at = panel.lookedAt(camera, eye);
      return !!at && Math.hypot(at.x - PX / 2, at.y - PX / 2) < PX / 2;
    });
  }

  /** How far away the nearest one seems */
  get distance(): number | undefined {
    return this.panels[this.nearest]?.distance;
  }

  private get visible(): boolean {
    return this.panels[0]?.visible ?? false;
  }
  private set visible(visible: boolean) {
    for (const panel of this.panels) panel.visible = visible;
  }

  stop(): void {
    this.since = undefined;
    this.visible = false;
  }
}
