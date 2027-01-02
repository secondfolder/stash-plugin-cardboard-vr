import { afterEach, expect, it, vi } from "vitest";
import { VideoActions } from "../../src/video-actions.ts";
import type { Player } from "../../src/vr-internals.ts";

afterEach(() => vi.unstubAllGlobals());

it("has no next video at the end of the queue, though Stash's button still has something to do", () => {
  document.body.innerHTML = `<div id="queue-content"><ol start="1">
    <li><a href="#1"></a></li><li class="current"><a href="#2"></a></li></ol></div>`;
  const skipButtons = { onNext: () => {}, onPrevious: () => {} };
  const player = { usingPlugin: () => true, skipButtons: () => skipButtons } as unknown as Player;
  const actions = new VideoActions(player);
  expect([actions.hasPrevious, actions.hasNext]).toEqual([true, false]);
  document.body.innerHTML = "";
});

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
