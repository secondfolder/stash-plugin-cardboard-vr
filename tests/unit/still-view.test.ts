import { describe, expect, it } from "vitest";
import {
  aboutX,
  aboutY,
  aboutZ,
  DEGREES,
  inverse,
  multiply,
  offsetFrom,
  type Quaternion,
  toward,
} from "../../src/quaternion.ts";
import { StillView, turnFrom } from "../../src/still-view.ts";

const AHEAD: Quaternion = [0, 0, 0, 1];
const facing = (left: number, up: number) => multiply(aboutY(left * DEGREES), aboutX(up * DEGREES));

function run(view: StillView, head: Quaternion, from: number, ms: number) {
  const seen: { left: number; up: number }[] = [];
  for (let at = from; at <= from + ms; at += 16) seen.push(offsetFrom(AHEAD, view.look(head, at)));
  return seen;
}

describe("keeping the view still", () => {
  it("follows the head until it's told to", () => {
    expect(new StillView().look(facing(30, 5), 0)).toEqual(facing(30, 5));
  });

  it("goes straight ahead and back without jumping, and still looks up and down", () => {
    const view = new StillView();
    view.look(facing(30, 0), 0);
    view.hold(AHEAD);
    const going = run(view, facing(30, 0), 16, 500);
    const steps = going.slice(1).map(({ left }, i) => Math.abs(left - (going[i]?.left ?? 0)));
    expect(Math.max(...steps)).toBeLessThan(4);
    expect(going.at(-1)?.left).toBeCloseTo(0);
    expect(run(view, facing(0, -20), 520, 50).at(-1)?.up).toBeCloseTo(-20);

    view.release();
    expect(run(view, facing(30, 0), 600, 500).at(-1)?.left).toBeCloseTo(30);
    expect(view.active).toBe(false);
  });

  it("doesn't take turning a tilted or leaning head for looking up or down", () => {
    for (const pitch of [-30, 0, 40]) {
      for (const lean of [-12, 0, 12]) {
        const ahead = multiply(aboutX(pitch * DEGREES), aboutZ(lean * DEGREES));
        for (const turn of [-35, -15, 15, 35]) {
          const aboutVertical = multiply(aboutY(turn * DEGREES), ahead);
          const aboutNeck = multiply(ahead, aboutY(turn * DEGREES));
          for (const head of [aboutVertical, toward(aboutVertical, aboutNeck, 0.5), aboutNeck]) {
            expect(Math.abs(turnFrom(ahead, head).up)).toBeLessThan(0.5);
            const view = new StillView();
            view.look(ahead, 0);
            view.hold(ahead);
            for (let at = 16; at < 500; at += 16) view.look(head, at);
            const { left, up } = offsetFrom([0, 0, 0, 1], multiply(inverse(ahead), view.look(head, 500)));
            expect(Math.hypot(left, up)).toBeLessThan(0.5);
          }
        }
        expect(Math.abs(turnFrom(ahead, multiply(ahead, aboutX(-20 * DEGREES))).up + 20)).toBeLessThan(1);
      }
    }
    expect(turnFrom(AHEAD, facing(30, -5)).up).toBeCloseTo(0);
  });

  it("can tell looking down from turning for a viewer who's lying down", () => {
    for (const base of [aboutX(90 * DEGREES), aboutX(120 * DEGREES), aboutZ(90 * DEGREES), aboutZ(-90 * DEGREES)]) {
      const turned = (left: number, up: number) => turnFrom(base, multiply(base, facing(left, up)), base);
      expect(turned(0, -23).up).toBeCloseTo(-23);
      expect(turned(35, 0).up).toBeCloseTo(0);
      expect(turned(35, 0).left).toBeCloseTo(35);
    }
  });
});

describe("stopping the view", () => {
  it("stops at once, whichever way the head goes, and catches up with it smoothly", () => {
    const view = new StillView();
    run(view, facing(5, -18), 0, 100);
    view.lock(facing(5, -18));
    const stopped = [...run(view, facing(5, -19), 116, 50), ...run(view, facing(12, -40), 180, 500)];
    for (const { left, up } of stopped) {
      expect(left).toBeCloseTo(5);
      expect(up).toBeCloseTo(-18);
    }
    view.release();
    const after = run(view, facing(12, -17), 700, 500).map(({ left }) => left);
    expect(after[0]).toBeLessThan(6);
    expect(after.at(-1)).toBeCloseTo(12);
    expect(view.active).toBe(false);
  });
});
