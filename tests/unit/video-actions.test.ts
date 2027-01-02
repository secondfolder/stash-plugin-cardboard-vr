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

it("has Stash convert the video from the same place, and plays the original from the start", () => {
  const streams = ["stream", "stream.mp4?resolution=ORIGINAL", "stream.mp4?resolution=FULL_HD"].map((end) => ({
    src: `http://x/scene/1/${end}`,
    offset: end !== "stream",
  }));
  const [original, , converted] = streams;
  const selector = { sources: streams, selectedIndex: 0, menu: { setSelectedSource: vi.fn() } };
  let [now, time] = [original, 540];
  const waiting = new Map<string, () => void>();
  const player = {
    usingPlugin: () => true,
    sourceSelector: () => selector,
    currentSource: () => now,
    currentTime: (to = time) => {
      time = to;
      return to;
    },
    one: (event: string, listener: () => void) => void waiting.set(event, listener),
    src: (stream: typeof now) => {
      [now, time] = [stream, 0];
    },
    play: vi.fn(async () => {}),
    paused: () => false,
  };
  const actions = new VideoActions(player as unknown as Player);

  actions.keepPlace();
  expect(now).toEqual(converted);
  // A copy, as Stash's player changes it
  expect(now).not.toBe(converted);
  expect([selector.selectedIndex, selector.menu.setSelectedSource.mock.lastCall]).toEqual([2, [converted]]);
  waiting.get("loadstart")?.();
  expect(time).toBe(540);
  expect(player.play).toHaveBeenCalled();
  expect(actions.isConverted).toBe(true);
  expect(actions.lighter).toBeUndefined();

  actions.playFromStart();
  expect(now).toEqual(original);
  expect([time, selector.selectedIndex]).toEqual([0, 0]);
});
