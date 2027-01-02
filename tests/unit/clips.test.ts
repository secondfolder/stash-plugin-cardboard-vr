import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { clips } from "../../src/clips.ts";
import type { Clip } from "../../src/find-markers.ts";
import { showScenesHere } from "../../src/scene-links.ts";
import { VideoActions } from "../../src/video-actions.ts";
import type { Player } from "../../src/vr-internals.ts";

const clip = (id: string, scene: string, from: number, to: number): Clip => ({
  ...{ id, scene, from, to, vr: true },
  ...{ title: `Marker ${id}`, sceneTitle: `Scene ${scene}` },
});
const LIST = [clip("a", "1", 10, 20), clip("b", "1", 50, 60), clip("c", "2", 5, 8)];

function setUp() {
  const video = { currentSrc: "", seeking: false, readyState: 4, ended: false };
  const state = { time: 0, paused: false, duration: 100 };
  const player = {
    el: () => ({ querySelector: () => video }),
    duration: () => state.duration,
    currentTime: (to = state.time) => {
      state.time = to;
      return to;
    },
    paused: () => state.paused,
    pause: () => {
      state.paused = true;
    },
    play: async () => {
      state.paused = false;
    },
    seeking: () => false,
    readyState: () => 4,
  };
  const actions = new VideoActions(player as unknown as Player);
  const load = (scene: string, time = 0) => {
    video.currentSrc = `http://x/scene/${scene}/stream`;
    state.time = time;
  };
  /** @returns Whether it's over there */
  const playTo = (time: number) => {
    state.time = time;
    return actions.isClipOver();
  };
  return { actions, state, load, playTo };
}

let went: string[];
let stop: () => void;
beforeEach(() => {
  vi.useFakeTimers();
  went = [];
  stop = showScenesHere((link) => went.push(link));
});
afterEach(() => {
  clips.stop();
  stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("goes from one marker to the next, whichever video it's in", () => {
  const { actions, state, load, playTo } = setUp();
  load("3", 70);
  actions.playClips({ clips: LIST, at: 0 });
  expect(went).toEqual(["/scenes/1?t=10"]);
  // The video from before is still there for a moment
  expect([actions.clip, playTo(99)]).toEqual([undefined, false]);

  load("1", 10);
  expect(actions.title).toBe("Marker a · Scene 1");
  expect(actions.span).toEqual({ from: 10, to: 20 });
  expect([playTo(10), playTo(19.9), playTo(20)]).toEqual([false, false, true]);
  actions.finishClip(false);
  // It's in the same video, so there's nothing to load
  expect([went.length, state.time, actions.clip?.id]).toEqual([1, 50, "b"]);
  expect([playTo(50), playTo(60)]).toEqual([false, true]);
  actions.finishClip(false);
  expect(went).toEqual(["/scenes/1?t=10", "/scenes/2?t=5"]);
  load("2", 5);
  playTo(6);
  expect([actions.hasNext, actions.hasPrevious, playTo(8)]).toEqual([false, true, true]);
  // After the last it waits at the start of that
  actions.finishClip(false);
  expect(state).toMatchObject({ time: 5, paused: true });
});

it("starts again while the menu's in use", () => {
  const { actions, state, load, playTo } = setUp();
  actions.playClips({ clips: LIST, at: 0 });
  load("1", 10);
  playTo(11);
  playTo(20);
  actions.finishClip(true);
  expect([state.time, actions.clip?.id]).toEqual([10, "a"]);
});

it("isn't over just because Stash went to where the video was last left", async () => {
  const { actions, state, load } = setUp();
  actions.playClips({ clips: LIST, at: 0 });
  load("1", 80);
  expect(actions.isClipOver()).toBe(false);
  expect(state.time).toBe(10);
  // It can go there later too
  state.time = 2;
  await vi.advanceTimersByTimeAsync(200);
  expect(state.time).toBe(10);
});

it("is shown even if it all went by while the page was too busy to notice", () => {
  const { actions, state, load, playTo } = setUp();
  actions.playClips({ clips: LIST, at: 2 });
  load("2", 9);
  state.paused = true;
  expect(actions.isClipOver()).toBe(false);
  expect(state).toMatchObject({ time: 5, paused: false });
  expect([playTo(6), playTo(8)]).toEqual([false, true]);
});

it("ends a moment before the video does, as Stash would go on by itself then", () => {
  const { actions, state, load, playTo } = setUp();
  actions.playClips({ clips: LIST, at: 1 });
  state.duration = 55;
  load("1", 50);
  expect([playTo(51), playTo(54.5), playTo(54.8)]).toEqual([false, false, true]);
});

it("can't be wound or looked through beyond its ends, until it's the whole video that's watched", () => {
  const { actions, state, load } = setUp();
  actions.playClips({ clips: LIST, at: 0 });
  load("1", 10);
  actions.seek(90);
  expect(state.time).toBe(19.5);
  actions.seek(0);
  expect(state.time).toBe(10);
  actions.watchWhole();
  actions.seek(90);
  expect([state.time, actions.clip, actions.span.to]).toEqual([90, undefined, 100]);
});

it("is over once the viewer goes to another video", () => {
  const { actions, load } = setUp();
  actions.playClips({ clips: LIST, at: 0 });
  load("1", 10);
  expect(actions.clip?.id).toBe("a");
  load("4");
  expect(actions.clip).toBeUndefined();
  load("1");
  expect(actions.clip).toBeUndefined();
});

it("is the queue, and gets more as it nears the end", async () => {
  const marker = (id: string) => ({
    id,
    title: id,
    seconds: 1,
    end_seconds: 2,
    scene: { id: "5", files: [], paths: {}, tags: [] },
  });
  const pages: number[] = [];
  vi.stubGlobal("fetch", async (_: unknown, { body }: { body: string }) => {
    const { query, variables } = JSON.parse(body);
    if (query.includes("general")) return { json: async () => ({ data: { configuration: { general: {} } } }) };
    pages.push(variables.filter.page);
    const found = { count: 5, scene_markers: [marker("c"), marker("d")] };
    return { json: async () => ({ data: { findSceneMarkers: found } }) };
  });
  const { actions, load } = setUp();
  const search = { filter: { per_page: 3, sort: "title", direction: "ASC" }, markers: {} } as const;
  actions.playClips({ clips: LIST, at: 1, next: { search, page: 2 } });
  load("1", 50);
  await vi.advanceTimersByTimeAsync(10);
  // One of them had moved since
  expect(clips.all.map(({ id }) => id)).toEqual(["a", "b", "c", "d"]);
  expect([pages, clips.hasMore]).toEqual([[2], false]);
  expect(actions.queue.known(0)).toEqual({ first: 1, last: 4, current: 2 });
  expect(actions.queue.between(0, 2, 0)).toMatchObject([
    { number: 1, title: "Marker a · Scene 1", current: false },
    { number: 2, current: true },
  ]);
  actions.queue.play(4);
  expect(went.at(-1)).toBe("/scenes/5?t=1");
});
