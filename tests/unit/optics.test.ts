import { expect, it } from "vitest";
import { screenParams } from "../../src/optics.ts";

it.each([
  ["15 Pro", 393, 852, 3, 460],
  ["15 Pro on its side", 852, 393, 3, 460],
  ["17 Pro Max", 440, 956, 3, 460],
  ["XR and 11", 414, 896, 2, 326],
])("knows the screen of an iPhone %s", (_, width, height, ratio, dpi) => {
  expect(screenParams(width, height, ratio)).toEqual({ xdpi: dpi, ydpi: dpi, bevelMm: 3 });
});

it("leaves iPhones with a home button to the display's list", () => {
  expect(screenParams(375, 667, 2)).toBeUndefined();
  expect(screenParams(414, 736, 3)).toBeUndefined();
});
