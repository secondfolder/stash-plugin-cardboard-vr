import { describe, expect, it } from "vitest";
import { beyondBand, Scroller, scrollSpeed, viewBeyond } from "../../src/scroller.ts";

const RANGE = { from: 0, to: 5000 };
function run(scroller: Scroller, beyond: number, from: number, ms: number, range = RANGE): void {
  for (let at = from; at <= from + ms; at += 20) scroller.frame(beyond, range, at);
}

describe("scrolling", () => {
  it("leaves the middle of the list still", () => {
    for (const up of [-18, -4, 0, 17]) expect(beyondBand(up)).toBeCloseTo(0);
    expect(beyondBand(23)).toBe(5);
    expect(beyondBand(-23)).toBe(-5);
    expect(scrollSpeed(0)).toBeCloseTo(0);
  });

  it("goes faster the further up or down is looked at, up to a point", () => {
    const speeds = [1, 3, 6, 12, 20, 30].map((down) => scrollSpeed(-down));
    expect(speeds[0]).toBeGreaterThan(0);
    for (let i = 1; i < speeds.length; i++) expect(speeds[i]).toBeGreaterThan((speeds[i - 1] ?? 0) * 1.5);
    expect(scrollSpeed(-40)).toBe(speeds.at(-1));
    expect(scrollSpeed(6)).toBeCloseTo(-scrollSpeed(-6));
  });

  it("moves the view with the head at first, and then less and less", () => {
    expect(viewBeyond(0.1)).toBeCloseTo(0.1, 2);
    const moves = [0, 5, 10, 15, 20].map((beyond) => viewBeyond(beyond + 1) - viewBeyond(beyond));
    for (let i = 1; i < moves.length; i++) expect(moves[i]).toBeLessThan(moves[i - 1] ?? 0);
    expect(viewBeyond(-40)).toBeCloseTo(-5, 0);
  });

  it("stops at once, and goes no further than the ends", () => {
    const scroller = new Scroller();
    scroller.start(1000);
    run(scroller, 8, 0, 1000);
    const at = scroller.offset;
    expect(at).toBeLessThan(1000);
    run(scroller, 0, 1000, 500);
    expect(scroller.offset).toBe(at);
    run(scroller, 20, 2000, 4000);
    expect(scroller.offset).toBe(0);
    run(scroller, -20, 7000, 4000, { from: 0, to: -50 });
    expect(scroller.offset).toBe(0);
  });
});
