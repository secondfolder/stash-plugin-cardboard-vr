import { describe, expect, it } from "vitest";
import { type Push, Scroller, scrollSpeed } from "../../src/scroller.ts";

const RANGE = { from: 0, to: 5000 };
/** @returns How far it goes in each tenth of a second */
function run(scroller: Scroller, push: Push | undefined, from: number, ms: number, range = RANGE): number[] {
  const steps: number[] = [];
  let before = scroller.offset;
  for (let at = from + 20; at <= from + ms; at += 20) {
    scroller.frame(push, range, at);
    if ((at - from) % 100) continue;
    steps.push(scroller.offset - before);
    before = scroller.offset;
  }
  return steps;
}

describe("scrolling", () => {
  it("starts at once but very slowly, and levels off after about a second", () => {
    const steps = run(new Scroller(), { direction: 1, beyond: 0 }, 0, 2000);
    expect(steps[0]).toBeGreaterThan(0);
    expect(steps[0]).toBeLessThan(2);
    for (let i = 1; i < 11; i++) expect(steps[i]).toBeGreaterThan(steps[i - 1] ?? 0);
    expect(steps[13]).toBeCloseTo(15);
    expect(steps.at(-1)).toBeCloseTo(15);
  });

  it("goes faster the further beyond the button it is, up to a point", () => {
    const speeds = [0, 3, 6, 12, 18].map((beyond) => scrollSpeed(5000, beyond));
    for (let i = 1; i < speeds.length; i++) expect(speeds[i]).toBeGreaterThan((speeds[i - 1] ?? 0) * 1.5);
    expect(scrollSpeed(5000, 40)).toBe(speeds.at(-1));
  });

  it("stops when it's looked away from, starts slowly again, and goes no further than the ends", () => {
    const scroller = new Scroller();
    scroller.start(1000);
    run(scroller, { direction: -1, beyond: 0 }, 0, 2000);
    const at = scroller.offset;
    expect(at).toBeLessThan(1000);
    run(scroller, undefined, 2000, 500);
    expect(scroller.offset).toBe(at);
    expect(run(scroller, { direction: 1, beyond: 0 }, 2500, 100)[0]).toBeLessThan(2);
    run(scroller, { direction: -1, beyond: 18 }, 3000, 4000);
    expect(scroller.offset).toBe(0);
    run(scroller, { direction: 1, beyond: 18 }, 8000, 4000, { from: 0, to: -50 });
    expect(scroller.offset).toBe(0);
  });

  it("goes a page smoothly for a tap", () => {
    const scroller = new Scroller();
    scroller.turn(600, 0);
    const steps = run(scroller, undefined, 0, 600);
    expect(Math.max(...steps)).toBeLessThan(300);
    expect(scroller.offset).toBe(600);
  });
});
