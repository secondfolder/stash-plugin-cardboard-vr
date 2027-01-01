import { describe, expect, it } from "vitest";
import { degreesFor, distanceFor, nearest, type Sample } from "../../src/depth.ts";

const [WIDTH, HEIGHT] = [288, 184];

/** Rough enough for no two parts to be alike */
function texture(seed: number): (x: number, y: number) => number {
  const spots = Array.from({ length: 64 * 64 }, (_, i) => (Math.sin((i + seed) * 127.1) * 43758.5453) % 1);
  return (x, y) => {
    const spot = (column: number, row: number) => Math.abs(spots[((row + 64) % 64) * 64 + ((column + 64) % 64)] ?? 0);
    const [i, j] = [Math.floor(x / 5), Math.floor(y / 5)];
    const [a, b] = [x / 5 - i, y / 5 - j];
    const top = spot(i, j) * (1 - a) + spot(i + 1, j) * a;
    return 255 * (top * (1 - b) + (spot(i, j + 1) * (1 - a) + spot(i + 1, j + 1) * a) * b);
  };
}
function sample(shade: (x: number, y: number) => number): Sample {
  const pixels = Array.from({ length: WIDTH * HEIGHT }, (_, i) => shade(i % WIDTH, Math.floor(i / WIDTH)));
  return { pixels, width: WIDTH, height: HEIGHT };
}

describe("working out how near a 3D video is", () => {
  it("goes by the nearest thing there is, even if it's small", () => {
    const [far, near] = [texture(1), texture(9)];
    // Four pixels to a degree, so these are 1 and 5 degrees apart
    const eye = (side: 1 | -1) =>
      sample((x, y) => {
        const own = x - side * 10;
        const isNear = own > 120 && own < 200 && y > 40 && y < 150;
        return isNear ? near(own, y) : far(x - side * 2, y);
      });
    expect(nearest(eye(1), eye(-1))).toBeCloseTo(5, 1);
  });

  it("finds parts of a pixel, and what's so far off that it's the same for both eyes", () => {
    const far = texture(3);
    expect(
      nearest(
        sample((x, y) => far(x - 3.3, y)),
        sample(far),
      ),
    ).toBeCloseTo(3.3 / 4, 1);
    expect(nearest(sample(far), sample(far))).toBeCloseTo(0, 1);
  });

  it("doesn't guess when it's plain, repeats itself, or isn't the same thing", () => {
    expect(
      nearest(
        sample(() => 90),
        sample(() => 90),
      ),
    ).toBeUndefined();
    const stripes = sample((x) => (x % 8 < 4 ? 40 : 200));
    expect(nearest(stripes, stripes)).toBeUndefined();
    expect(nearest(sample(texture(1)), sample(texture(50)))).toBeUndefined();
  });

  it("turns how far apart the eyes' pictures are into metres, and back", () => {
    expect(distanceFor(2.444, 0.064)).toBeCloseTo(1.5, 2);
    expect(degreesFor(distanceFor(5, 0.064), 0.064)).toBeCloseTo(5);
    expect(distanceFor(0, 0.064)).toBe(Number.POSITIVE_INFINITY);
  });
});
