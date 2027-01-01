import { aboutX, aboutY, multiply, type Quaternion } from "./quaternion.ts";
import type { Display } from "./vr-internals.ts";

/** What the lens correction needs to know about the screen: pixels per inch, and the case's edge below it */
export type ScreenParams = { xdpi: number; ydpi: number; bevelMm: number };

const BEZEL_MM = 3;

/**
 * The size of an iPhone's screen, which Safari doesn't say. A rule rather than a list of models, so it covers new ones.
 *
 * Every iPhone without a home button has a screen more than twice as long as it's wide, with 460 pixels per inch, or 326
 * if it's a 2× one. It's about 8% off for the 12 and 13 mini, which look just like an iPhone X from here.
 *
 * @returns Undefined for the rest, which the display has in a list of its own
 */
export function screenParams(width: number, height: number, pixelRatio: number): ScreenParams | undefined {
  if (Math.max(width, height) <= 2 * Math.min(width, height)) return undefined;
  const dpi = pixelRatio >= 3 ? 460 : 326;
  return { xdpi: dpi, ydpi: dpi, bevelMm: BEZEL_MM };
}

/**
 * Which way to turn from straight ahead to look at a place on the screen, as seen through its lens. It's what the display's
 * lens correction does, the other way round.
 *
 * @param x, y How far across the screen it is from its left, and down it from its top, from 0 to 1
 * @returns Undefined if the display has changed
 */
export function throughLens(info: Display["deviceInfo_"], x: number, y: number): Quaternion | undefined {
  const { device, viewer, distortion } = info ?? {};
  if (!device || !viewer || !distortion) return undefined;
  const side = x < 0.5 ? -1 : 1;
  const lens = {
    x: (device.widthMeters + side * viewer.interLensDistance) / 2,
    y: viewer.baselineLensDistance - device.bevelMeters,
  };
  const right = (x * device.widthMeters - lens.x) / viewer.screenLensDistance;
  const up = ((1 - y) * device.heightMeters - lens.y) / viewer.screenLensDistance;
  const out = Math.hypot(right, up);
  const scale = out ? distortion.distort(out) / out : 1;
  const [seenRight, seenUp] = [right * scale, up * scale];
  return multiply(aboutY(-Math.atan(seenRight)), aboutX(Math.atan(seenUp / Math.hypot(seenRight, 1))));
}
