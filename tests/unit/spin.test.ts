import { describe, expect, it } from "vitest";
import { aboutX, aboutY, aboutZ, DEGREES, multiply, type Quaternion } from "../../src/quaternion.ts";
import { Spin } from "../../src/spin.ts";

/** Turned about the vertical, then facing up or down, then tilted towards a shoulder */
const head = (left: number, up: number, tilt = 0): Quaternion =>
  multiply(multiply(aboutY(left * DEGREES), aboutX(up * DEGREES)), aboutZ(tilt * DEGREES));
const spun = (from: Quaternion, to: Quaternion) => new Spin(from).since(to) / DEGREES;

describe("turning with the head's tilt", () => {
  it.each([1, 5, -12, 30, -90, 120])("follows it exactly, however little it is: %i°", (tilt) => {
    expect(spun(head(0, 0), head(0, 0, tilt))).toBeCloseTo(tilt);
    expect(spun(head(40, -10), head(65, -30, tilt))).toBeCloseTo(tilt);
  });

  it.each([-60, -45, -25, 0, 20])("doesn't turn when the head's turned but level, facing %i° up", (up) => {
    for (const left of [-80, -40, -10, 15, 50, 90]) {
      expect(spun(head(0, 0), head(left, up))).toBeCloseTo(0);
      expect(spun(head(0, Math.min(up, 30)), head(left, up))).toBeCloseTo(0);
    }
  });

  it.each([36, 45, 55])("doesn't turn when it's opened while facing %i° up, and the head's then turned", (up) => {
    for (const left of [-60, -30, 20, 45]) {
      // With the body, or about the neck of someone who's leaning back
      expect(spun(head(0, up), head(left, up))).toBeCloseTo(0);
      expect(spun(head(0, up), multiply(head(0, up), head(left, 0)))).toBeCloseTo(0);
    }
    expect(spun(head(0, up), head(0, up, 25))).toBeCloseTo(25);
  });

  it("starts from however the head was tilted", () => {
    expect(spun(head(0, 0, 20), head(30, -30, 20))).toBeCloseTo(0);
    expect(spun(head(0, 0, 20), head(0, 0, 35))).toBeCloseTo(15);
  });

  it("goes by the viewer's own neck when they're lying down", () => {
    const lying = head(70, 85, 10);
    const turned = (left: number, tilt: number) => multiply(lying, head(left, -10, tilt));
    expect(spun(lying, turned(30, 0))).toBeCloseTo(0);
    expect(spun(lying, turned(30, 25))).toBeCloseTo(25);
  });

  it("stays as it was while facing straight down", () => {
    const spin = new Spin(head(0, 0));
    spin.since(head(0, -40, 10));
    expect(spin.since(head(70, -88, 40)) / DEGREES).toBeCloseTo(10);
  });
});
