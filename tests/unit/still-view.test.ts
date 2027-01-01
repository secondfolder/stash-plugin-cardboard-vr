import { describe, expect, it } from "vitest";
import { aboutX, aboutY, DEGREES, multiply, offsetFrom, type Quaternion } from "../../src/quaternion.ts";
import { StillView } from "../../src/still-view.ts";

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
});
