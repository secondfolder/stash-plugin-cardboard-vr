import { afterEach, expect, it, vi } from "vitest";
import { KindDetector } from "../../src/detect-kind.ts";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const video = { currentSrc: "http://x/scene/1/stream", readyState: 4, videoWidth: 200, videoHeight: 100 };

it("goes by what Stash knows if the video can't be looked at", async () => {
  const tags = [{ name: "Fisheye" }, { name: "200°" }];
  const findScene = {
    id: "1",
    title: "",
    files: [{ basename: "trip_TB.mp4", width: 200, height: 100 }],
    paths: {},
    tags,
  };
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ json: async () => ({ data: { findScene } }) }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
  const detector = new KindDetector(video as HTMLVideoElement, () => true);
  for (const guess of [await detector.guessWithin(200), await detector.finish()]) {
    expect(guess).toMatchObject({ screening: "Fisheye200 TB", layout: { reason: 'the file name has "TB"' } });
  }
  expect(warned).toHaveBeenCalledOnce();
});
