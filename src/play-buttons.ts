import { Stare } from "./menu.ts";
import { Panel } from "./panel.ts";
import { aboutX, aboutY, aboutZ, DEGREES, forward, multiply, type Quaternion, rollBetween } from "./quaternion.ts";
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
  /** How far away what's there seems */
  distanceAt: (camera: Quaternion) => number;
  now: number;
};
/** @property progress How far through staring at a button it is, if the viewer's looking at one or near it */
type Looked = { progress?: number; chosen: boolean };

/**
 * Buttons for playing a paused video, all around it. They stay put in it, and are far enough apart that there's about one
 * in view wherever the viewer looks
 */
export class PlayButtons {
  private readonly panels: Panel[];
  private places: Quaternion[] = [];
  private since?: number;
  private stare = new Stare<number>(STARE_MS);
  private nearest?: number;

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
  frame({ paused, hidden, camera, lookedFrom = camera, distanceAt, now }: Frame): Looked {
    if (!paused) {
      this.stop();
      return { chosen: false };
    }
    if (this.since === undefined) {
      this.since = now;
      this.places = spreadFrom(lookedFrom);
    }
    const shows = !hidden && now - this.since > AFTER_MS;
    // Whatever's under the gaze as they come up wasn't chosen
    if (shows && !this.visible) this.stare.hold();
    this.visible = shows;
    if (!shows) return { chosen: false };
    return this.look(camera, distanceAt, now);
  }

  private look(camera: Quaternion, distanceAt: Frame["distanceAt"], now: number): Looked {
    const offs = this.panels.map((each) => {
      const at = each.lookedAt(camera);
      return at ? Math.hypot(at.x - PX / 2, at.y - PX / 2) / PX : Infinity;
    });
    const off = Math.min(...offs);
    const nearest = offs.indexOf(off);
    const panel = this.panels[nearest];
    const place = this.places[nearest];
    if (panel && place && nearest !== this.nearest) {
      this.nearest = nearest;
      panel.distance = distanceAt(place);
    }
    // Upright for the viewer, who may be lying down
    if (panel && place) panel.spin(rollBetween(place, camera) ?? 0);
    const isOn = off < 0.5;
    for (const each of this.panels) each.opacity = isOn && each === panel ? 1 : DIM;
    const { progress, chosen } = this.stare.look(isOn ? nearest : undefined, now);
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
    return this.panels[this.nearest ?? 0]?.distance;
  }

  private get visible(): boolean {
    return this.panels[0]?.visible ?? false;
  }
  private set visible(visible: boolean) {
    if (visible === this.visible) return;
    for (const [i, panel] of this.panels.entries()) {
      const place = this.places[i];
      if (visible && place) panel.place(place);
      panel.visible = visible;
    }
    this.nearest = undefined;
  }

  stop(): void {
    this.since = undefined;
    this.visible = false;
  }
}
