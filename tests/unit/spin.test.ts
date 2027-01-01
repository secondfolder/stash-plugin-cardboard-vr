import { describe, expect, it } from "vitest";
import {
  aboutX,
  aboutY,
  aboutZ,
  angleBetween,
  DEGREES,
  multiply,
  type Quaternion,
  rollOf,
} from "../../src/quaternion.ts";
import { Spin } from "../../src/spin.ts";

const AHEAD: Quaternion = [0, 0, 0, 1];
const head = (left: number, up: number, roll: number) =>
  multiply(multiply(aboutY(left * DEGREES), aboutX(up * DEGREES)), aboutZ(roll * DEGREES));

/** What it's turned to after a second of the camera being there */
function after(camera: Quaternion, facing = AHEAD): Quaternion {
  const spin = new Spin();
  let spun = facing;
  for (let now = 0; now <= 1000; now += 16) spun = spin.follow(spun, camera, now);
  return spun;
}

describe("turning with the phone", () => {
  it.each([30, -30, 90, -90, 170])("turns as far as the phone's been spun: %i°", (roll) => {
    expect(rollOf(after(head(0, 0, roll))) / DEGREES).toBeCloseTo(roll, 0);
  });

  it("does so wherever it was put, and stays in its place", () => {
    const facing = head(120, -20, 15);
    const camera = multiply(facing, aboutZ(60 * DEGREES));
    expect(angleBetween(after(camera, facing), camera) / DEGREES).toBeLessThan(1);
  });

  it("goes the short way round", () => {
    const spun = after(multiply(head(0, 0, 170), aboutZ(40 * DEGREES)), head(0, 0, 170));
    expect(Math.abs(rollOf(spun) / DEGREES + 150)).toBeLessThan(1);
  });

  it("doesn't turn all at once", () => {
    const spin = new Spin();
    spin.follow(AHEAD, AHEAD, 0);
    expect(rollOf(spin.follow(AHEAD, head(0, 0, 90), 16)) / DEGREES).toBeLessThan(20);
  });

  it.each([
    [0, 0, 6],
    [25, 15, 0],
    [-25, -24, 0],
    [30, -24, 0],
  ])("stays as it is while it's looked around: %i° left, %i° up, tilted %i°", (left, up, roll) => {
    expect(after(head(left, up, roll))).toBe(AHEAD);
  });

  it("stays as it is from behind it", () => {
    expect(after(head(150, 0, 40))).toBe(AHEAD);
  });
});
