import { afterEach, expect, it, vi } from "vitest";
import { VideoActions } from "../../src/video-actions.ts";
import type { Player } from "../../src/vr-internals.ts";

afterEach(() => vi.unstubAllGlobals());

it("keeps the next video's title when the last one's fails to load", async () => {
  const answers = new Map<string, { resolve(answer: object): void; reject(error: Error): void }>();
  const ask = (_address: URL, { body }: { body: string }) =>
    new Promise((resolve, reject) => answers.set(JSON.parse(body).variables.id, { resolve, reject }));
  vi.stubGlobal("fetch", ask);
  const video = { currentSrc: "http://x/scene/1/stream" };
  const actions = new VideoActions({ el: () => ({ querySelector: () => video }) } as unknown as Player);

  const first = actions.prepare();
  video.currentSrc = "http://x/scene/2/stream";
  const second = actions.prepare();
  answers.get("1")?.reject(new Error("offline"));
  await first;
  const findScene = { id: "2", title: "The second", files: [], paths: {}, scene_markers: [] };
  answers.get("2")?.resolve({ json: async () => ({ data: { findScene } }) });
  await second;
  expect(actions.title).toBe("The second");
});
