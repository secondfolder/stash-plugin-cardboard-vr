import { describe, expect, it } from "vitest";
import { makeFisheye, makeHalf } from "../../src/big-screen.ts";
import type { Vr } from "../../src/vr-internals.ts";

const ACROSS = 33;

/** Which way each part of the picture is, in degrees right and up, by where it is from -0.5 to 0.5 */
function shapeOf(make: (vr: Vr, aspect: number) => boolean, aspect: number) {
  const attribute = (size: number) => ({ array: new Float32Array(ACROSS * ACROSS * size), count: ACROSS * ACROSS });
  const [position, uv] = [attribute(3), attribute(2)];
  const movieScreen = {
    geometry: { attributes: { position, uv } },
    material: {},
    scale: { set: () => undefined },
    quaternion: { set: () => undefined },
  };
  if (!make({ movieScreen } as unknown as Vr, aspect)) throw new Error("It was refused");
  return (across: number, up: number) => {
    const distances = Array.from({ length: ACROSS * ACROSS }, (_, i) =>
      Math.hypot((uv.array[i * 2] ?? 0) - 0.5 - across, (uv.array[i * 2 + 1] ?? 0) - 0.5 - up),
    );
    const i = distances.indexOf(Math.min(...distances));
    const [x = 0, y = 0, z = 0] = position.array.subarray(i * 3, i * 3 + 3);
    return [Math.atan2(x, -z), Math.atan2(y, Math.hypot(x, z))].map((angle) => Math.round((angle * 180) / Math.PI));
  };
}

describe("one picture for both eyes, around the viewer", () => {
  it("goes halfway round, and as high as its shape makes it", () => {
    const square = shapeOf(makeHalf, 1);
    expect(square(0, 0)).toEqual([0, 0]);
    expect(square(0.5, 0)).toEqual([90, 0]);
    expect(square(0, 0.5)[1]).toBe(90);
    expect(shapeOf(makeHalf, 16 / 9)(0, 0.5)).toEqual([0, 51]);
  });

  it("goes by how far from the middle it is, through a fisheye lens", () => {
    const wide = shapeOf(makeFisheye, 2);
    expect(wide(0, 0)).toEqual([0, 0]);
    expect(wide(0.25, 0)[0]).toBeCloseTo(47.5, -1);
    expect(wide(-0.5, 0)).toEqual([-95, 0]);
    expect(wide(0, 0.5)[1]).toBeCloseTo(47.5, -1);
  });
});
