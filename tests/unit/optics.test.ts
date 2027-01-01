import { expect, it } from "vitest";
import { androidScreenParams, screenParams, withPicture } from "../../src/optics.ts";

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

it("takes an Android phone's screen to be 68 mm wide, whichever way it's held", () => {
  const params = androidScreenParams(412, 915, 2.625);
  expect((412 * 2.625 * 25.4) / params.xdpi).toBeCloseTo(68);
  expect(androidScreenParams(915, 412, 2.625)).toEqual(params);
});

it("takes the screen to be bigger for a smaller picture", () => {
  expect(withPicture({ xdpi: 460, ydpi: 460, bevelMm: 3 }, 80)).toEqual({ xdpi: 368, ydpi: 368, bevelMm: 3 });
});
