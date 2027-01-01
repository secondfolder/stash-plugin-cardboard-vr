/** How fast it goes, in the menu's pixels a second, for looking this many degrees beyond the band, or further */
const FASTEST = 1600;
const FURTHEST = 30;
/** Slow for the first few degrees, to be able to go just a row */
const CURVE = 1.7;
/** No more than this goes by between frames, so that it doesn't jump after the page has been busy */
const LONGEST_FRAME_MS = 100;

/** Looking no further up or down than this from the middle of a list, in degrees, leaves it still. It's about two rows of Browse high */
const BAND = 18;
/** How much further the view goes than that, however far the head does */
const GIVES = 5;

/** The least and the most that a list can be scrolled, in pixels */
export type Range = { from: number; to: number };

/** How many degrees beyond the band is being looked at. Above it is more than 0 */
export const beyondBand = (up: number): number => Math.sign(up) * Math.max(0, Math.abs(up) - BAND);

/** How far beyond it the view goes. It follows the head at first, and then less and less */
export const viewBeyond = (beyond: number): number =>
  Math.sign(beyond) * GIVES * (1 - Math.exp(-Math.abs(beyond) / GIVES));

/** Down the list is more than 0 */
export const scrollSpeed = (beyond: number): number =>
  -Math.sign(beyond) * FASTEST * Math.min(1, Math.abs(beyond) / FURTHEST) ** CURVE;

/** How far down a list is, as it's scrolled by looking above and below its middle */
export class Scroller {
  offset = 0;
  private lastAt = 0;

  /** Goes straight there */
  start(offset: number): void {
    this.offset = offset;
  }

  /** Call for every frame */
  frame(beyond: number, range: Range, now: number): void {
    const elapsed = Math.min(LONGEST_FRAME_MS, now - this.lastAt);
    this.lastAt = now;
    const offset = this.offset + (scrollSpeed(beyond) * elapsed) / 1000;
    this.offset = Math.max(range.from, Math.min(Math.max(range.from, range.to), offset));
  }
}
