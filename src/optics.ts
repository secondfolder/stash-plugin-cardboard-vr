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
