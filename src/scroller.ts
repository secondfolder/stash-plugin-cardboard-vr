/** How fast it goes for looking at a button, in the menu's pixels a second */
const LEVEL = 150;
/** It starts at this much of that, and takes so long to get there */
const SLOWEST = 0.06;
const SPEED_UP_MS = 1100;
/** How fast it goes for looking this many degrees beyond the button, or further */
const FASTEST = 2600;
const FURTHEST = 18;
/** How long it takes to go a page, for a tap */
const PAGE_MS = 400;
/** No more than this goes by between frames, so that it doesn't jump after the page has been busy */
const LONGEST_FRAME_MS = 100;

/** What a button is doing to a list: which way it goes, and how many degrees beyond the button is being looked at */
export type Push = { direction: 1 | -1; beyond: number };
/** The least and the most that a list can be scrolled, in pixels */
export type Range = { from: number; to: number };

/** @param forMs How long the button's been looked at */
export function scrollSpeed(forMs: number, beyond: number): number {
  const part = Math.min(1, forMs / SPEED_UP_MS);
  const level = LEVEL * (FASTEST / LEVEL) ** Math.min(1, Math.max(0, beyond) / FURTHEST);
  return level * (SLOWEST + (1 - SLOWEST) * part * part);
}

/** How far down a list is, as it's scrolled by looking at the buttons above and below it */
export class Scroller {
  offset = 0;
  private pushed?: { direction: 1 | -1; since: number };
  private page?: { from: number; by: number; since: number };
  private lastAt = 0;

  /** Goes straight there */
  start(offset: number): void {
    this.offset = offset;
    this.pushed = undefined;
    this.page = undefined;
  }

  /** Goes so many pixels, smoothly */
  turn(by: number, now: number): void {
    this.page = { from: this.offset, by, since: now };
  }

  /** Call for every frame */
  frame(push: Push | undefined, range: Range, now: number): void {
    const elapsed = Math.min(LONGEST_FRAME_MS, now - this.lastAt);
    this.lastAt = now;
    if (!push) this.pushed = undefined;
    else if (this.pushed?.direction !== push.direction) this.pushed = { direction: push.direction, since: now };
    if (this.page) {
      const part = Math.min(1, (now - this.page.since) / PAGE_MS);
      this.offset = this.page.from + this.page.by * part * part * (3 - 2 * part);
      if (part === 1) this.page = undefined;
    } else if (push && this.pushed) {
      this.offset += (push.direction * scrollSpeed(now - this.pushed.since, push.beyond) * elapsed) / 1000;
    }
    this.offset = Math.max(range.from, Math.min(Math.max(range.from, range.to), this.offset));
  }
}
