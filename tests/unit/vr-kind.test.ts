import { expect, it } from "vitest";
import { compareHalves, degreesOf, readScreening } from "../../src/vr-kind.ts";

it("reads types that were saved, whichever version saved them", () => {
  for (const same of ["180 LR", "360 Mono", "Fisheye220 TB", "Screen", "Screen LR"])
    expect(readScreening(same)).toBe(same);
  expect(readScreening("Fisheye LR")).toBe("Fisheye190 LR");
  for (const unknown of [undefined, "", "170 LR", "180 XY", "180 LR more"])
    expect(readScreening(unknown)).toBeUndefined();
});

it("knows how far around each goes", () => {
  expect([degreesOf("150"), degreesOf("Fisheye220"), degreesOf("Screen")]).toEqual([150, 220, undefined]);
});

it("compares the edge of a fisheye lens's circle with what's around it", () => {
  const [width, height] = [160, 80];
  const shadeAt = (i: number, outside: number) => {
    const [x, y] = [i % (width / 2), Math.floor(i / width)];
    return Math.hypot(x - 39.5, y - 39.5) < 40 ? 120 + 60 * Math.sin(x / 7 + y / 11) : outside;
  };
  const rim = (outside: number) => {
    const pixels = Array.from({ length: width * height }, (_, i) => shadeAt(i, outside));
    return compareHalves({ pixels, width, height }, 0, 0, width, height)?.rim;
  };
  expect(rim(0)?.outside).toBe(0);
  expect(rim(0)?.inside).toBeGreaterThan(90);
  expect(rim(70)?.outside).toBe(70);
});
