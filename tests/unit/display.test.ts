import { afterEach, describe, expect, it, vi } from "vitest";
import { drawSharply } from "../../src/display.ts";
import type { Display } from "../../src/vr-internals.ts";

afterEach(() => vi.unstubAllGlobals());

describe("how much detail is drawn", () => {
  it.each([
    ["all of an iPhone's", 393, 852, 3, 1],
    ["less of a very big one's", 480, 1066, 3, 2900 / 3198],
  ])("is %s", (_, width, height, ratio, scale) => {
    vi.stubGlobal("screen", { width, height });
    vi.stubGlobal("devicePixelRatio", ratio);
    const display = { config: { BUFFER_SCALE: 0.5 }, bufferScale_: 0.5 } as Display;
    drawSharply(display);
    expect(display.config?.BUFFER_SCALE).toBeCloseTo(scale);
    expect(display.bufferScale_).toBe(display.config?.BUFFER_SCALE);
  });
});
