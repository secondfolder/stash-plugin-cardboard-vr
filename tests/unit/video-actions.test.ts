import { afterEach, describe, expect, it, vi } from "vitest";
import { isUnplayable } from "../../src/playable.ts";
import { VideoActions } from "../../src/video-actions.ts";
import type { Player } from "../../src/vr-internals.ts";

vi.mock("../../src/playable.ts", () => ({ isUnplayable: vi.fn(async () => false) }));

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

/** A 3840 × 1920 video at 60 fps, that's being played in one of Stash's qualities */
async function converting(sizes: string[], hasOriginal = true) {
  const findScene = {
    ...{ id: "1", title: "", paths: {}, scene_markers: [] },
    files: [{ basename: "a.mp4", width: 3840, height: 1920, frame_rate: 60, video_codec: "hevc" }],
  };
  vi.stubGlobal("fetch", async () => ({ json: async () => ({ data: { findScene } }) }));
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
  });
  const as = (end: string) => ({ src: `http://x/scene/1/${end}`, offset: end !== "stream" });
  const sources = [...(hasOriginal ? ["stream"] : []), ...sizes.map((size) => `stream.mp4?resolution=${size}`)].map(as);
  let now = sources[0];
  const loaded = { s: 0 };
  const buffered = { length: 1, end: () => loaded.s };
  const video = { currentSrc: "http://x/scene/1/stream", currentTime: 0, playbackRate: 1, readyState: 0, buffered };
  const listeners = new Map<string, () => void>();
  const player = {
    ...{ el: () => ({ querySelector: () => video }), usingPlugin: () => true, sourceSelector: () => ({ sources }) },
    ...{ currentSource: () => now, currentTime: () => 540, one: () => {}, play: async () => {}, paused: () => false },
    on: (event: string, listener: () => void) => void listeners.set(event, listener),
    src: (stream: typeof now) => {
      now = stream;
    },
  };
  const actions = new VideoActions(player as unknown as Player);
  await actions.prepare();
  let at = 0;
  /** @returns What it lowered the quality to */
  const play = (speed: number, seconds = 13) => {
    Object.assign(video, { currentTime: 0.1 });
    loaded.s = 0;
    const lowered: (string | undefined)[] = [];
    for (let i = 0; i < seconds * 10; i++) {
      at += 100;
      video.currentTime += speed / 10;
      loaded.s = video.currentTime;
      const found = actions.keepUp(at);
      if (found) lowered.push(found.size);
    }
    return lowered;
  };
  const choose = (size: string) => player.src(as(`stream.mp4?resolution=${size}`));
  return { actions, video, play, choose, seek: () => listeners.get("seeking")?.(), size: () => now?.src.split("=")[1] };
}

it("lowers the quality if the server can't keep up, and then remembers what it managed", async () => {
  const { actions, play, size } = await converting(["FULL_HD", "STANDARD_HD", "STANDARD"]);
  expect(actions.keepPlace()).toBe("480p");
  expect(play(1)).toEqual([]);
  expect(actions.tooSlow).toBeUndefined();
  expect(play(0.5)).toEqual([]);
  expect([size(), actions.tooSlow]).toEqual(["STANDARD", "play the original"]);
  // Now that it's known, it isn't offered again
  actions.playFromStart();
  expect(actions.lighter).toBeUndefined();
});

it("goes down to a size the server should manage", async () => {
  const { actions, play, size } = await converting(["FULL_HD", "STANDARD"]);
  vi.spyOn(actions, "lighter", "get").mockReturnValue({
    ...{ stream: { src: "http://x/scene/1/stream.mp4?resolution=FULL_HD", offset: true }, isQuick: false },
  });
  actions.keepPlace();
  expect(play(0.75)).toEqual(["480p"]);
  expect([size(), actions.tooSlow]).toEqual(["STANDARD", undefined]);
});

it("leaves the quality to the viewer if they chose it, and says what would help", async () => {
  const { actions, play, choose, seek, size } = await converting(["FULL_HD", "STANDARD"]);
  choose("FULL_HD");
  expect(play(0.75)).toEqual([]);
  expect([size(), actions.tooSlow]).toEqual(["FULL_HD", "lower the quality"]);
  seek();
  expect(actions.tooSlow).toBeUndefined();

  const other = await converting(["STANDARD"], false);
  other.play(0.5);
  expect(other.actions.tooSlow).toBe("nothing");
});

it("keeps to the quality that's chosen", async () => {
  const { actions, play, size } = await converting(["FULL_HD", "STANDARD"]);
  const choose = (at: number) => actions.chooseQuality(actions.qualities[at]?.stream.src ?? "");
  expect(actions.originalSize).toBe("3840 × 1920");
  choose(0);
  expect(actions.hasChosen).toBe(false);
  choose(1);
  expect([size(), actions.hasChosen]).toEqual(["FULL_HD", true]);
  expect(play(0.75)).toEqual([]);
  expect([size(), actions.tooSlow]).toEqual(["FULL_HD", "lower the quality"]);
  choose(0);
  expect([size(), actions.isConverted]).toEqual([undefined, false]);
});

describe("a type of file that the browser can't play", () => {
  const unplayable = async () => {
    vi.mocked(isUnplayable).mockResolvedValueOnce(true);
    const all = await converting(["FULL_HD", "STANDARD"]);
    await Promise.resolve();
    return all;
  };

  it("is converted without asking, and once", async () => {
    const { actions, size } = await unplayable();
    expect(isUnplayable).toHaveBeenLastCalledWith(expect.objectContaining({ width: 3840 }), "http://x/scene/1/stream");
    expect(actions.lighter?.isQuick).toBe(false);
    expect(actions.skipUnplayable()).toEqual({ size: "480p" });
    expect(size()).toBe("STANDARD");
    expect(actions.skipUnplayable()).toBeUndefined();
  });

  it("isn't gone back to for playing from the start, or when the server can't keep up", async () => {
    const { actions, play, size } = await unplayable();
    actions.skipUnplayable();
    actions.playFromStart();
    expect(size()).toBe("STANDARD");
    play(0.5);
    expect(actions.tooSlow).toBe("nothing");
  });

  it("is left alone if it's playing after all, or the viewer chose it", async () => {
    const playing = await unplayable();
    playing.video.readyState = 1;
    expect(playing.actions.skipUnplayable()).toBeUndefined();
    const chosen = await unplayable();
    chosen.actions.hasChosen = true;
    expect(chosen.actions.skipUnplayable()).toBeUndefined();
  });

  it("isn't taken for the next scene's", async () => {
    const { actions, video } = await unplayable();
    video.currentSrc = "http://x/scene/2/stream";
    const prepare = vi.spyOn(actions, "prepare").mockResolvedValue();
    expect(actions.skipUnplayable()).toBeUndefined();
    actions.skipUnplayable();
    expect(prepare).toHaveBeenCalledTimes(1);
  });
});
