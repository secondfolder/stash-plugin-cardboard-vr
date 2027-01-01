import { describe, expect, it } from "vitest";
import {
  aboutX,
  aboutY,
  aboutZ,
  DEGREES,
  forward,
  multiply,
  type Quaternion,
  rollBetween,
} from "../../src/quaternion.ts";

const facing = (left: number, up: number, tilt = 0): Quaternion =>
  multiply(multiply(aboutY(left * DEGREES), aboutX(up * DEGREES)), aboutZ(tilt * DEGREES));

describe("how far one view is turned from another", () => {
  it("is all there is of a tilt", () => {
    for (const tilt of [-120, -30, 5, 90]) {
      expect((rollBetween(facing(20, 30), facing(20, 30, tilt)) ?? 0) / DEGREES).toBeCloseTo(tilt);
    }
  });

  it("is none for looking straight up, down or across in the view", () => {
    const from = facing(10, 40);
    for (const to of [multiply(from, aboutY(0.5)), multiply(from, aboutX(-0.7))])
      expect(rollBetween(from, to)).toBeCloseTo(0);
  });

  it("is what makes something look level from its side, for a level head that's looking up", () => {
    const [from, to] = [facing(0, 40), facing(30, 40)];
    const roll = rollBetween(from, to) ?? 0;
    expect(Math.abs(roll / DEGREES)).toBeGreaterThan(15);
    // Once it's turned by that, only looking across and up or down is left between them
    const left = multiply([-from[0], -from[1], -from[2], from[3]], to);
    expect(rollBetween(aboutZ(roll), left)).toBeCloseTo(0);
    expect(forward(to)[1]).toBeCloseTo(Math.sin(40 * DEGREES));
  });

  it("can't tell from the other way round", () => {
    expect(rollBetween(facing(0, 0), facing(180, 0))).toBeUndefined();
  });
});
