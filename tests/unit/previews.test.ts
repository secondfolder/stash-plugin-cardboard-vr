import { describe, expect, it } from "vitest";
import { HEIGHT, pixelsFor, WIDTH } from "../../src/previews.ts";
import type { Screening } from "../../src/vr-kind.ts";

const SOURCE = { width: 400, height: 200 };

/** Where in the video, from 0 to 1 across and down, a place in the preview comes from */
function from(as: Screening, across: number, down: number) {
  const pixel = pixelsFor(as, SOURCE, 2)[Math.floor(down * HEIGHT) * WIDTH + Math.floor(across * WIDTH)] ?? -1;
  if (pixel < 0) return undefined;
  return [(pixel % SOURCE.width) / SOURCE.width, Math.floor(pixel / SOURCE.width) / SOURCE.height];
}

describe("what each type would look like", () => {
  it("has what's straight ahead for an eye in the middle", () => {
    const middle = (as: Screening) => from(as, 0.5, 0.5)?.map((at) => Math.round(at * 20) / 20);
    expect(middle("360 Mono")).toEqual([0.5, 0.5]);
    expect(middle("180 LR")).toEqual([0.25, 0.5]);
    expect(middle("Fisheye190 TB")).toEqual([0.5, 0.25]);
  });

  it("has nothing around a big screen", () => {
    expect(from("Screen", 0.01, 0.5)).toBeUndefined();
    expect(from("180 Mono", 0.01, 0.5)).toBeDefined();
  });
});
