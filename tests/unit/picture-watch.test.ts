import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PictureWatch } from "../../src/picture-watch.ts";

beforeEach(() => void vi.stubGlobal("HTMLMediaElement", { HAVE_FUTURE_DATA: 3 }));
afterEach(() => void vi.unstubAllGlobals());

/** @param says Whether the browser says when there's a new picture */
function playing(says = true) {
  const asked: (() => void)[] = [];
  const video = {
    ...{ seeking: false, paused: false, ended: false, error: null, readyState: 4, videoWidth: 960, currentTime: 540 },
    requestVideoFrameCallback: (shown: () => void) => asked.push(shown),
  };
  const shows = { picture: "a" as string | undefined };
  const watch = new PictureWatch(() => shows.picture);
  let now = 0;
  const frame = () => watch.frame(video as unknown as HTMLVideoElement, now);
  /** @returns How long until it's said to have no picture, if it is */
  const play = (ms: number, hasPicture = false) => {
    const from = now;
    let found: number | undefined;
    for (const until = now + ms; now < until; ) {
      now += 100;
      if (!video.paused) video.currentTime += 0.1;
      if (hasPicture) shows.picture = `${now}`;
      if (hasPicture && says) for (const shown of asked.splice(0)) shown();
      if (frame()) found ??= now - from;
    }
    return found;
  };
  const jump = () => {
    video.seeking = true;
    frame();
    video.seeking = false;
  };
  const skip = (ms: number) => {
    now += ms;
  };
  return { video, shows, play, jump, skip };
}

it("notices that there's been no picture since the video went somewhere else", () => {
  const { shows, play, jump } = playing();
  expect(play(5000, true)).toBeUndefined();
  // It's not for the same one staying there without having gone anywhere
  expect(play(20_000)).toBeUndefined();
  jump();
  expect(play(5000)).toBe(3100);
  // Until there is one
  expect(play(1000, true)).toBe(undefined);
  jump();
  shows.picture = "";
  expect(play(5000)).toBe(3100);
});

it("takes longer to be sure if the browser hasn't shown that it'd say so, and only if it's black", () => {
  const black = playing(false);
  black.shows.picture = "";
  expect(black.play(9500)).toBeUndefined();
  expect(black.play(2000)).toBeDefined();
  expect(playing(false).play(30_000)).toBeUndefined();
  // As on an iPhone, which says so only until the video's hidden
  const { play, jump, shows } = playing();
  play(1000, true);
  jump();
  shows.picture = "b";
  expect(play(30_000)).toBeUndefined();
});

it("leaves a video alone if its picture changes, though the browser says nothing about that", () => {
  const { play, jump, shows } = playing(false);
  expect(play(5000, true)).toBeUndefined();
  jump();
  shows.picture = "";
  play(4000);
  expect(play(5000, true)).toBeUndefined();
  expect(play(1000)).toBeUndefined();
});

it.each([
  { paused: true },
  { readyState: 2 },
  { videoWidth: 0 },
  { error: {} },
  { requestVideoFrameCallback: undefined },
])("has nothing to say of one that isn't playing, or that there's no telling about: %o", (state) => {
  const { video, shows, play } = playing();
  shows.picture = "";
  Object.assign(video, state);
  expect(play(20_000)).toBeUndefined();
});

it("starts again after a while with no frames, and has nothing to say if the picture can't be read", () => {
  const { shows, play, skip } = playing();
  shows.picture = "";
  play(9000);
  skip(5000);
  expect(play(9000)).toBeUndefined();
  const other = playing();
  other.shows.picture = undefined;
  expect(other.play(20_000)).toBeUndefined();
});
