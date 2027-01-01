import { DEGREES, forward, type Quaternion } from "./quaternion.ts";
import { eyesOf, partsOf, type Screening, type Shape } from "./vr-kind.ts";

const PX_PER_DEGREE = 4;
/** What's within this far of the middle of the view is what it's about, in degrees */
const MIDDLE = 10;
/** Nearer to the middle counts for more: by this far away, it's about half as much */
const COUNTS_HALF = 7;
/** Blocks are compared, in pixels of the samples */
const BLOCK = 24;
const BLOCK_EVERY = 8;
/** Only every so many of their pixels */
const SKIP = 2;
/** How far apart the eyes' pictures of something can be, in degrees. Below 0 is further than anything can be */
const LEAST = -1.5;
const MOST = 36;
/** What to look at of each eye's picture, in pixels. The right one reaches further left, to find what's near in it */
export const REACH = MOST * PX_PER_DEGREE;
export const SIDE = 2 * MIDDLE * PX_PER_DEGREE + BLOCK;
export const RIGHT_WIDTH = REACH + SIDE - LEAST * PX_PER_DEGREE;
/** Out of 255. Any less varied, and there's nothing to go by */
const PLAIN = 6;
/** How alike the eyes' pictures of something are, at least, and how much less alike those next to it have to be */
const ALIKE = 0.8;
const CLEARLY = 0.04;
/** Fewer blocks than this could be chance */
const ENOUGH = 8;
/** A little nearer than most of it, as the near side of something is what's seen first */
const NEARISH = 0.65;

/** One eye's picture of what's behind the menu, in shades of grey */
export type Sample = { pixels: ArrayLike<number>; width: number; height: number };

/** How far something has to be for the eyes' pictures of it to be so many degrees apart. Infinity if they aren't */
export const distanceFor = (degrees: number, eyesApart: number): number =>
  degrees <= 0 ? Number.POSITIVE_INFINITY : eyesApart / 2 / Math.tan((degrees * DEGREES) / 2);

/** The other way round */
export const degreesFor = (distance: number, eyesApart: number): number =>
  (2 * Math.atan(eyesApart / 2 / distance)) / DEGREES;

type Match = { /** In pixels */ shift: number /** How much it counts */; weight: number };

/** How far to the left in the right eye's picture each part of the left eye's is, where there's any telling */
function matches(left: Sample, right: Sample): Match[] {
  const found: Match[] = [];
  const count = (BLOCK / SKIP) ** 2;
  /** The mean and the spread of a block */
  const about = ({ pixels, width }: Sample, x: number, y: number) => {
    let [sum, squares] = [0, 0];
    for (let row = y; row < y + BLOCK; row += SKIP) {
      for (let column = x; column < x + BLOCK; column += SKIP) {
        const shade = pixels[row * width + column] ?? 0;
        sum += shade;
        squares += shade * shade;
      }
    }
    const mean = sum / count;
    return { mean, spread: Math.sqrt(Math.max(0, squares / count - mean * mean)) };
  };
  const furthest = right.width - BLOCK;
  for (let y = 0; y + BLOCK <= left.height; y += BLOCK_EVERY) {
    // Each is looked for in the same places of the same row
    const others = Array.from({ length: furthest + 1 }, (_, x) => about(right, x, y));
    for (let x = 0; x + BLOCK <= left.width; x += BLOCK_EVERY) {
      const one = about(left, x, y);
      if (one.spread < PLAIN) continue;
      const [nearest, least] = [REACH, LEAST * PX_PER_DEGREE];
      const scores: number[] = [];
      for (let shift = least; shift <= nearest; shift++) {
        const at = x + REACH - shift;
        const two = others[at];
        if (!two || two.spread < PLAIN) {
          scores.push(0);
          continue;
        }
        let together = 0;
        for (let row = y; row < y + BLOCK; row += SKIP) {
          for (let column = 0; column < BLOCK; column += SKIP) {
            together +=
              (left.pixels[row * left.width + x + column] ?? 0) * (right.pixels[row * right.width + at + column] ?? 0);
          }
        }
        scores.push((together / count - one.mean * two.mean) / (one.spread * two.spread));
      }
      const score = Math.max(...scores);
      const best = scores.indexOf(score);
      // At either end, the real one may be further still
      if (score < ALIKE || best === 0 || best === scores.length - 1) continue;
      // Stripes and the like match in several places
      const rival = Math.max(...scores.filter((_, i) => Math.abs(i - best) > 4));
      if (score - rival < CLEARLY) continue;
      const [before, after] = [scores[best - 1] ?? 0, scores[best + 1] ?? 0];
      const curve = before - 2 * score + after;
      const off = Math.hypot(x + BLOCK / 2 - left.width / 2, y + BLOCK / 2 - left.height / 2) / PX_PER_DEGREE;
      found.push({
        shift: least + best + (curve < 0 ? (before - after) / (2 * curve) : 0),
        weight: 0.5 ** ((off / COUNTS_HALF) ** 2),
      });
    }
  }
  return found;
}

/**
 * How near what's in the middle is, by how many degrees apart the eyes' pictures of it are. Undefined if there's no
 * telling
 *
 * @param left SIDE wide and high
 * @param right RIGHT_WIDTH wide and SIDE high, from REACH further left
 */
export function focus(left: Sample, right: Sample): number | undefined {
  const found = matches(left, right).sort((a, b) => a.shift - b.shift);
  if (found.length < ENOUGH) return undefined;
  let rest = found.reduce((sum, { weight }) => sum + weight, 0) * NEARISH;
  const at = found.find(({ weight }) => {
    rest -= weight;
    return rest <= 0;
  });
  return (at?.shift ?? 0) / PX_PER_DEGREE;
}

export type Measured = {
  /** In degrees, or undefined if there was no telling */
  apart?: number;
  /** How long it took */
  ms: number;
};

/** How many degrees of the view each eye's picture covers. In the middle, a fisheye lens's is much like any other */
const DEGREES_ACROSS: Partial<Record<Shape, number>> = { "180": 180, Fisheye: 190, "360": 360 };

/** Undefined if the video isn't 3D, or is on a screen, which is somewhere else */
function eyesIn(screening: Screening | undefined) {
  const { shape, layout } = partsOf(screening ?? "Screen");
  const wide = DEGREES_ACROSS[shape];
  return wide && layout !== "Mono" ? { wide, ...eyesOf(layout) } : undefined;
}

/**
 * Measures how near what's in the middle of the view seems, in the frame that's showing.
 *
 * @returns Undefined if the video isn't 3D, or has nothing to show yet
 */
export function measure(
  video: HTMLVideoElement,
  screening: Screening | undefined,
  camera: Quaternion,
): Measured | undefined {
  const eyes = eyesIn(screening);
  const { videoWidth, videoHeight } = video;
  if (!eyes || !videoWidth || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return undefined;
  const startedAt = performance.now();
  const [x, y, z] = forward(camera);
  const left = Math.atan2(-x, -z) / DEGREES;
  const up = Math.asin(Math.max(-1, Math.min(1, y))) / DEGREES;
  // Further up or down, the picture's stretched sideways, so there's more of it across the same view
  const stretch = 1 / Math.max(0.3, Math.cos(up * DEGREES));
  const eye = { width: videoWidth * eyes.part.x, height: videoHeight * eyes.part.y };
  // Of the video's, for each of the samples'
  const scale = { x: (eye.width * stretch) / eyes.wide / PX_PER_DEGREE, y: eye.height / 180 / PX_PER_DEGREE };
  const from = {
    x: eye.width * (0.5 - left / eyes.wide) - (SIDE / 2) * scale.x,
    y: eye.height * (0.5 - up / 180) - (SIDE / 2) * scale.y,
  };
  const canvas = document.createElement("canvas");
  canvas.width = RIGHT_WIDTH;
  canvas.height = 2 * SIDE;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return undefined;
  /** Keeps within that eye's picture, and leaves the rest empty, rather than going over into the other one's */
  const draw = (corner: { x: number; y: number }, at: number, width: number, down: number) => {
    const [x0, x1] = [Math.max(0, at), Math.min(eye.width, at + width * scale.x)];
    const [y0, y1] = [Math.max(0, from.y), Math.min(eye.height, from.y + SIDE * scale.y)];
    if (x1 <= x0 || y1 <= y0) return;
    const [w, h] = [x1 - x0, y1 - y0];
    const place = [(x0 - at) / scale.x, down + (y0 - from.y) / scale.y, w / scale.x, h / scale.y] as const;
    context.drawImage(video, corner.x + x0, corner.y + y0, w, h, ...place);
  };
  draw({ x: 0, y: 0 }, from.x, SIDE, 0);
  const other = { x: videoWidth * eyes.right.x, y: videoHeight * eyes.right.y };
  draw(other, from.x - REACH * scale.x, RIGHT_WIDTH, SIDE);
  const sample = (width: number, top: number): Sample => {
    const { data } = context.getImageData(0, top, width, SIDE);
    const pixels = new Uint8Array(width * SIDE);
    for (let i = 0; i < pixels.length; i++) {
      pixels[i] = 0.299 * (data[i * 4] ?? 0) + 0.587 * (data[i * 4 + 1] ?? 0) + 0.114 * (data[i * 4 + 2] ?? 0);
    }
    return { pixels, width, height: SIDE };
  };
  const apart = focus(sample(SIDE, 0), sample(RIGHT_WIDTH, SIDE));
  return { apart, ms: performance.now() - startedAt };
}

/** Where the menu goes if there's nothing to match, in metres */
export const USUAL = 1.5;
/** The big screen is a good way back, and there's nothing nearer */
const IN_FRONT_OF_SCREEN = 3;
/** Any nearer, and eyes have to cross too far */
const CLOSEST = 0.15;
/** Any further looks no different. By hand it can go on a bit, for trying it out */
const FURTHEST = 4;
const FURTHEST_BY_HAND = 8;
/** How much nearer than what it's over, in degrees between the eyes' pictures */
const IN_FRONT = 0.3;
/** How often to look again, unless that's slow enough for frames to be missed: then it's no more than this much of the time */
const LOOK_EVERY_MS = 700;
const MOST_OF_TIME = 0.02;
/** It stays where it is for changes smaller than this, in degrees or as a part of what it is */
const CHANGED = { degrees: 0.4, part: 0.12 };
/** How long it takes to get most of the way to somewhere else */
const GLIDE_MS = 350;

const within = (least: number, value: number, most: number) => Math.max(least, Math.min(most, value));

/** What's being looked at, and how */
export type Looking = {
  video: HTMLVideoElement | null;
  screening: Screening | undefined;
  camera: Quaternion;
  /** In metres */
  eyesApart: number;
};

/** How far away the menu and the pointer should seem: just in front of what they're over, as that changes */
export class MenuDepth {
  private measured?: Measured;
  /** The last few measurements, in degrees. The middle one's used, so that an odd one doesn't matter */
  private recent: number[] = [];
  /** What's being matched, in degrees */
  private apart?: number;
  private matched = USUAL;
  /** How many times as far as that the viewer's moved it, which stays for the next time */
  private moved = 1;
  /** On its way to where it should be */
  private shown = USUAL;
  private lastAt = 0;
  private nextAt = 0;
  private seen = "";

  /** @param measuring Only tests have another */
  constructor(private readonly measuring = measure) {}

  /** Goes straight to what's there now. If there's no telling, it stays as it was */
  match(looking: Looking, now: number): void {
    const apart = this.look(looking, now);
    this.recent = apart === undefined ? [] : [apart, apart];
    if (apart !== undefined || !this.canMeasure(looking)) this.settleOn(apart, looking);
    this.shown = this.distance;
  }

  /**
   * Call for every frame in which it should follow what's there
   *
   * @returns Whether it's moved
   */
  follow(looking: Looking, now: number): boolean {
    if (now >= this.nextAt && this.canMeasure(looking)) {
      const { video, camera } = looking;
      // Nothing's changed while it's paused
      const seen = `${video?.currentTime} ${camera.map((part) => part.toFixed(2))}`;
      const apart = seen === this.seen ? undefined : this.look(looking, now);
      this.seen = seen;
      if (apart !== undefined) {
        this.recent = [...this.recent, apart].slice(-3);
        const middle = this.recent.toSorted((a, b) => a - b)[Math.floor((this.recent.length - 1) / 2)] ?? apart;
        const change = Math.abs(middle - (this.apart ?? Number.POSITIVE_INFINITY));
        if (change > Math.max(CHANGED.degrees, CHANGED.part * (this.apart ?? 0))) this.settleOn(middle, looking);
      }
    }
    return this.glide(now);
  }

  /** The video's a different one */
  forget(): void {
    this.measured = undefined;
    this.recent = [];
    this.apart = undefined;
    this.matched = USUAL;
    this.shown = this.distance;
  }

  private canMeasure({ video, screening }: Looking): boolean {
    return !!video && !!eyesIn(screening);
  }

  private look({ video, screening, camera }: Looking, now: number): number | undefined {
    try {
      this.measured = video ? this.measuring(video, screening, camera) : undefined;
    } catch {
      this.measured = undefined;
    }
    this.nextAt = now + Math.max(LOOK_EVERY_MS, (this.measured?.ms ?? 0) / MOST_OF_TIME);
    return this.measured?.apart;
  }

  private settleOn(apart: number | undefined, { screening, eyesApart }: Looking): void {
    this.apart = apart;
    this.nearest = apart === undefined ? undefined : distanceFor(apart, eyesApart);
    const isScreen = !!screening && partsOf(screening).shape === "Screen";
    if (apart === undefined) this.matched = isScreen ? IN_FRONT_OF_SCREEN : USUAL;
    else this.matched = within(CLOSEST, distanceFor(apart + IN_FRONT, eyesApart), FURTHEST);
  }
  private nearest?: number;

  /** Evenly for the eyes, which turn about as much from 0.2 m to 0.25 m as from 0.5 m to 1 m */
  private glide(now: number): boolean {
    const part = 1 - Math.exp(-Math.min(100, now - this.lastAt) / GLIDE_MS);
    this.lastAt = now;
    const { shown, distance } = this;
    if (shown === distance) return false;
    const next = 1 / (1 / shown + (1 / distance - 1 / shown) * part);
    this.shown = Math.abs(1 / next - 1 / distance) < 0.005 ? distance : next;
    return true;
  }

  /** Where it should be */
  get distance(): number {
    return within(CLOSEST, this.matched * this.moved, FURTHEST_BY_HAND);
  }

  /** Where it is, which may be on its way there */
  get now(): number {
    return this.shown;
  }

  move(times: number): void {
    this.moveTo(this.distance * times);
  }

  /** To so many metres away */
  moveTo(distance: number): void {
    this.moved = distance / this.matched;
    this.moved = this.distance / this.matched;
    this.shown = this.distance;
  }

  /** Back to what matches */
  reset(): void {
    this.moved = 1;
  }

  /** For trying it out */
  about(what: "Menu" | "Cursor"): string {
    const metres = (distance: number) => (distance > 20 ? "far off" : `${distance.toFixed(2)} m`);
    const { measured, nearest: near } = this;
    const video = near === undefined ? (measured ? "can't tell" : "not 3D") : metres(near);
    const by = Math.round((this.moved - 1) * 100);
    const moved = by ? ` (${by > 0 ? "+" : "−"}${Math.abs(by)}%)` : "";
    const took = measured && what === "Menu" ? `, ${Math.round(measured.ms)} ms` : "";
    return `${what} ${metres(this.distance)}${moved}, video ${video}${took}`;
  }
}
