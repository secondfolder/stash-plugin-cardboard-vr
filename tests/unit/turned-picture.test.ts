import { describe, expect, it } from "vitest";
import { HeldWay, pictureOn } from "../../src/turned-picture.ts";

/** Holds the phone with gravity going that way for so long, and says whether it settled */
function hold(held: HeldWay, x: number, y: number, from: number, ms: number): boolean {
  let settled = false;
  for (let at = from; at <= from + ms; at += 20) settled = held.add(x, y, at) || settled;
  return settled;
}

describe("which way the phone's been turned", () => {
  it("goes by which side is up, once it's on its side", () => {
    const held = new HeldWay(90);
    expect(hold(held, 2, -9.5, 0, 2000)).toBe(false);
    expect(hold(held, 9.5, -1, 2000, 200)).toBe(false);
    expect(hold(held, 9.5, -1, 2200, 400)).toBe(true);
    expect(held.way).toBe(-90);
  });

  it("can tell lying on your back, and isn't changed by pointing straight up or a little past it", () => {
    const held = new HeldWay(90);
    expect(hold(held, 3.5, 0, 0, 500)).toBe(true);
    expect(held.way).toBe(-90);
    expect(hold(held, 0, 0, 500, 3000)).toBe(false);
    expect(hold(held, -6, 0, 3500, 3000)).toBe(false);
    expect(held.way).toBe(-90);
    expect(hold(held, -9.5, 0, 6500, 1200)).toBe(true);
    expect(held.way).toBe(90);
  });
});

describe("the picture's place on the page", () => {
  it("is exactly as long as the screen in an app on the Home Screen, wherever the page starts", () => {
    // Below the status bar, which is how Stash's own icon opens
    expect(pictureOn({ height: 790, insetTop: 0 }, 852, true)).toEqual({ length: 852, middle: 364 });
    expect(pictureOn({ height: 852, insetTop: 59 }, 852, true)).toEqual({ length: 852, middle: 426 });
  });

  it("fills the window in Safari", () => {
    expect(pictureOn({ height: 659, insetTop: 0 }, 852, false)).toEqual({ length: 659, middle: 329.5 });
  });
});
