import { DEGREES, forward, type Quaternion } from "./quaternion.ts";
import type { Screening } from "./vr-kind.ts";

/** How much of the view to measure, in degrees. It's what's behind the menu, and some more to find the other eye's in */
const WIDE = 72;
const HIGH = 46;
const PX_PER_DEGREE = 4;
/** Blocks are compared, in pixels of the samples */
const BLOCK = 24;
const BLOCK_EVERY = 12;
/** Only every so many of their pixels */
const SKIP = 2;
/** How far apart the eyes' pictures of something can be, in degrees. Below 0 is further than anything can be */
const LEAST = -1.5;
const MOST = 9;
/** Out of 255. Any less varied, and there's nothing to go by */
const PLAIN = 7;
/** How alike the eyes' pictures of something are, at least, and how much less alike those next to it have to be */
const ALIKE = 0.85;
const CLEARLY = 0.04;
/** Fewer blocks than this could be chance */
const ENOUGH = 10;
/** Nearer than all but this part of them. The very nearest may be mistakes */
const NEAREST = 0.9;

/** One eye's picture of what's behind the menu, in shades of grey */
export type Sample = { pixels: ArrayLike<number>; width: number; height: number };

/** How far something has to be for the eyes' pictures of it to be so many degrees apart. Infinity if they aren't */
export const distanceFor = (degrees: number, eyesApart: number): number =>
  degrees <= 0 ? Number.POSITIVE_INFINITY : eyesApart / 2 / Math.tan((degrees * DEGREES) / 2);

/** The other way round */
export const degreesFor = (distance: number, eyesApart: number): number =>
  (2 * Math.atan(eyesApart / 2 / distance)) / DEGREES;

/** How far to the left in the right eye's picture each part of the left eye's is, in pixels, where there's any telling */
export function shifts(left: Sample, right: Sample, least: number, most: number): number[] {
  const { width, height } = left;
  const found: number[] = [];
  const count = (BLOCK / SKIP) ** 2;
  /** The mean and the spread of a block, and how alike it is to another */
  const about = ({ pixels }: Sample, x: number, y: number) => {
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
  for (let y = 0; y + BLOCK <= height; y += BLOCK_EVERY) {
    for (let x = Math.max(0, most); x + BLOCK - Math.min(0, least) <= width; x += BLOCK_EVERY) {
      const one = about(left, x, y);
      if (one.spread < PLAIN) continue;
      const scores: number[] = [];
      for (let shift = least; shift <= most; shift++) {
        const two = about(right, x - shift, y);
        let together = 0;
        for (let row = y; row < y + BLOCK; row += SKIP) {
          for (let column = x; column < x + BLOCK; column += SKIP) {
            together += (left.pixels[row * width + column] ?? 0) * (right.pixels[row * width + column - shift] ?? 0);
          }
        }
        scores.push(two.spread < PLAIN ? 0 : (together / count - one.mean * two.mean) / (one.spread * two.spread));
      }
      const best = scores.indexOf(Math.max(...scores));
      const score = scores[best] ?? 0;
      // At either end, the real one may be further still
      if (score < ALIKE || best === 0 || best === scores.length - 1) continue;
      // Stripes and the like match in several places
      const rival = Math.max(...scores.filter((_, i) => Math.abs(i - best) > 4));
      if (score - rival < CLEARLY) continue;
      const [before, after] = [scores[best - 1] ?? 0, scores[best + 1] ?? 0];
      const curve = before - 2 * score + after;
      found.push(least + best + (curve < 0 ? (before - after) / (2 * curve) : 0));
    }
  }
  return found;
}

/** How near the nearest things are, by how far apart the eyes' pictures of them are. Undefined if there's no telling */
export function nearest(left: Sample, right: Sample): number | undefined {
  const found = shifts(left, right, Math.round(LEAST * PX_PER_DEGREE), MOST * PX_PER_DEGREE).sort((a, b) => a - b);
  if (found.length < ENOUGH) return undefined;
  return (found[Math.floor((found.length - 1) * NEAREST)] ?? 0) / PX_PER_DEGREE;
}

export type Measured = {
  /** In degrees, or undefined if there was no telling */
  apart?: number;
  /** How long it took */
  ms: number;
};

/** Where in the video each eye's picture is, as parts of the whole, and how many degrees of the view it covers */
const EYES: Partial<
  Record<Screening, { wide: number; right: { x: number; y: number }; part: { x: number; y: number } }>
> = {
  "180 LR": { wide: 180, right: { x: 0.5, y: 0 }, part: { x: 0.5, y: 1 } },
  "360 TB": { wide: 360, right: { x: 0, y: 0.5 }, part: { x: 1, y: 0.5 } },
};

/**
 * Measures how near what's in front of the camera seems, in the frame that's showing.
 *
 * @returns Undefined if the video isn't 3D, or has nothing to show yet
 */
export function measure(
  video: HTMLVideoElement,
  screening: Screening | undefined,
  camera: Quaternion,
): Measured | undefined {
  const eyes = screening && EYES[screening];
  const { videoWidth, videoHeight } = video;
  if (!eyes || !videoWidth || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return undefined;
  const startedAt = performance.now();
  const [x, y, z] = forward(camera);
  const left = Math.atan2(-x, -z) / DEGREES;
  const up = Math.asin(Math.max(-1, Math.min(1, y))) / DEGREES;
  // Further up or down, the picture's stretched sideways, so there's more of it across the same view
  const stretch = 1 / Math.max(0.3, Math.cos(up * DEGREES));
  const [width, height] = [WIDE * PX_PER_DEGREE, HIGH * PX_PER_DEGREE];
  const eye = { width: videoWidth * eyes.part.x, height: videoHeight * eyes.part.y };
  const source = { width: (eye.width * WIDE * stretch) / eyes.wide, height: (eye.height * HIGH) / 180 };
  // Kept within the picture, rather than going over into the other eye's
  const within = (middle: number, size: number, all: number) => Math.max(0, Math.min(all - size, middle - size / 2));
  const from = {
    x: within(eye.width * (0.5 - left / eyes.wide), source.width, eye.width),
    y: within(eye.height * (0.5 - up / 180), source.height, eye.height),
  };
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = 2 * height;
  const context = canvas.getContext("2d");
  if (!context) return undefined;
  context.drawImage(video, from.x, from.y, source.width, source.height, 0, 0, width, height);
  const other = { x: from.x + videoWidth * eyes.right.x, y: from.y + videoHeight * eyes.right.y };
  context.drawImage(video, other.x, other.y, source.width, source.height, 0, height, width, height);
  const { data } = context.getImageData(0, 0, width, 2 * height);
  const pixels = new Uint8Array(width * height * 2);
  for (let i = 0; i < pixels.length; i++) {
    pixels[i] = 0.299 * (data[i * 4] ?? 0) + 0.587 * (data[i * 4 + 1] ?? 0) + 0.114 * (data[i * 4 + 2] ?? 0);
  }
  const sample = (start: number): Sample => ({ pixels: pixels.subarray(start, start + width * height), width, height });
  const apart = nearest(sample(0), sample(width * height));
  return { apart, ms: performance.now() - startedAt };
}

/** Where the menu goes if there's nothing to match, in metres */
export const USUAL = 1.5;
/** The big screen is a good way back, and there's nothing nearer */
const IN_FRONT_OF_SCREEN = 3;
/** Any nearer, and eyes have to cross too far. Any further looks no different */
const CLOSEST = 0.7;
const FURTHEST = 4;
/** How much nearer than what's behind it, in degrees between the eyes' pictures */
const IN_FRONT = 0.3;
/** How far the viewer can move it by hand */
const BY_HAND = { closest: 0.3, furthest: 8 };

/** How far away the menu should seem */
export class MenuDepth {
  private measured?: Measured;
  private matched = USUAL;
  /** How many times as far as that the viewer's moved it, which stays for the next time */
  private moved = 1;

  /** @param eyesApart In metres */
  match(video: HTMLVideoElement | null, screening: Screening | undefined, camera: Quaternion, eyesApart: number): void {
    try {
      this.measured = video ? measure(video, screening, camera) : undefined;
    } catch {
      this.measured = undefined;
    }
    const { apart } = this.measured ?? {};
    if (apart === undefined) this.matched = screening === "Screen" ? IN_FRONT_OF_SCREEN : USUAL;
    else this.matched = Math.max(CLOSEST, Math.min(FURTHEST, distanceFor(apart + IN_FRONT, eyesApart)));
    this.nearest = apart === undefined ? undefined : distanceFor(apart, eyesApart);
  }
  private nearest?: number;

  get distance(): number {
    return Math.max(BY_HAND.closest, Math.min(BY_HAND.furthest, this.matched * this.moved));
  }

  move(times: number): void {
    this.moveTo(this.distance * times);
  }

  /** To so many metres away */
  moveTo(distance: number): void {
    this.moved = distance / this.matched;
    this.moved = this.distance / this.matched;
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
