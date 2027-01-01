import { afterEach, expect, it, vi } from "vitest";
import { KindDetector } from "../../src/detect-kind.ts";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const video = { currentSrc: "http://x/scene/1/stream", readyState: 4, videoWidth: 200, videoHeight: 100 };

it("goes by what Stash knows if the video can't be looked at", async () => {
  const findScene = { id: "1", title: "", files: [{ basename: "trip_TB.mp4", width: 200, height: 100 }], paths: {} };
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ json: async () => ({ data: { findScene } }) }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
  const detector = new KindDetector(video as HTMLVideoElement, () => true);
  expect(await detector.guessWithin(200)).toBe("360 TB");
  expect(await detector.finish()).toBe("360 TB");
  expect(warned).toHaveBeenCalledOnce();
});
