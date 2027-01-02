import { expect, it } from "vitest";
import { oneEyePoints, throughOneEye } from "../../src/one-eye.ts";
import { usualScreenParams } from "../../src/optics.ts";

const DEGREES = Math.PI / 180;
/** Sees twice as far across as up and down, and further to the left than to the right */
const info = {
  constructor: {},
  getFieldOfViewLeftEye: () => ({
    ...{ leftDegrees: Math.atan(1.2) / DEGREES, rightDegrees: Math.atan(0.8) / DEGREES },
    ...{ upDegrees: Math.atan(0.5) / DEGREES, downDegrees: Math.atan(0.5) / DEGREES },
  }),
} as Parameters<typeof throughOneEye>[0];

/** How far right and up of straight ahead, a metre ahead */
const facing = (x: number, y: number, width: number, height: number) => {
  const [qx, qy, qz, qw] = throughOneEye(info, { x, y, width, height }) ?? [0, 0, 0, 1];
  // Where straight ahead, which is -z, is turned to
  const ahead = [-2 * (qx * qz + qw * qy), -2 * (qy * qz - qw * qx), -(1 - 2 * (qx * qx + qy * qy))] as const;
  return [ahead[0] / -ahead[2], ahead[1] / -ahead[2]].map((out) => Math.round(out * 1000) / 1000 + 0);
};

it("knows what's been clicked in the eye's picture", () => {
  expect(facing(600, 250, 1000, 500)).toEqual([0, 0]);
  expect(facing(0, 0, 1000, 500)).toEqual([-1.2, 0.5]);
  expect(facing(1000, 500, 1000, 500)).toEqual([0.8, -0.5]);
  // With bars above and below it, and at its sides
  expect(facing(0, 250, 1000, 1000)).toEqual([-1.2, 0.5]);
  expect(facing(500, 0, 2000, 500)).toEqual([-1.2, 0.5]);
});

it("puts only the left eye's picture in the window, without stretching it", () => {
  const corners = (width: number, height: number) => {
    const points = [...(oneEyePoints(2, 2, { width, height }, info) ?? [])];
    return Array.from({ length: 8 }, (_, i) => points.slice(i * 5, i * 5 + 5));
  };
  const [bottomLeft, , , topRight, ...right] = corners(1000, 1000);
  expect(bottomLeft).toEqual([-1, -0.5, 0, 0, 0]);
  expect(topRight).toEqual([1, 0.5, 1, 1, 0]);
  expect(right.every(([x, y]) => x === 2 && y === 2)).toBe(true);
  expect(corners(2000, 500)[3]).toEqual([0.5, 1, 1, 1, 0]);
});

it("takes the computer's screen to be as big as a phone's", () => {
  const { xdpi, ydpi } = usualScreenParams(1512, 982, 2);
  expect((1512 * 2 * 25.4) / xdpi).toBeCloseTo(141);
  expect((982 * 2 * 25.4) / ydpi).toBeCloseTo(65);
});
