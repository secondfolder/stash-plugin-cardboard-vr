import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Waiting } from "../../src/waiting.ts";

// The tests' page has no such numbers
beforeEach(() => void vi.stubGlobal("HTMLMediaElement", { HAVE_FUTURE_DATA: 3, NETWORK_IDLE: 1 }));
afterEach(() => void vi.unstubAllGlobals());

const LOADING = {
  seeking: false,
  currentTime: 0,
  readyState: 1,
  networkState: 2,
  paused: false,
  ended: false,
  error: null,
};

function asVideo({ loaded = [], ...state }: { loaded?: [number, number][]; [key: string]: unknown }) {
  const buffered = { length: loaded.length, start: (i: number) => loaded[i]?.[0], end: (i: number) => loaded[i]?.[1] };
  return Object.assign(new EventTarget(), LOADING, state, { buffered }) as unknown as HTMLVideoElement;
}

/** @param arrivals How many times more of it arrives meanwhile */
function waited(ms: number, state: Parameters<typeof asVideo>[0], arrivals = 0): Waiting {
  const waiting = new Waiting();
  const video = asVideo(state);
  waiting.frame(video, 0, video.currentTime);
  for (let i = 0; i < arrivals; i++) video.dispatchEvent(new Event("progress"));
  waiting.frame(video, ms, video.currentTime);
  return waiting;
}

describe("Waiting", () => {
  const seeking = { seeking: true, currentTime: 540 };

  it("says what it's waiting for, and for how long it has been", () => {
    expect(waited(3000, seeking).words).toBe("Loading...");
    expect(waited(8000, seeking).words).toBe("Still getting to 9:00 in the video (8 s so far)");
    expect(waited(83_000, seeking).words).toBe("Still getting to 9:00 in the video (1 min 23 s so far)");
    expect(waited(8000, {}).words).toBe("Still waiting for the video (8 s so far)");
    expect(waited(8000, { seeking: true }).words).toBe("Still waiting for the video (8 s so far)");
  });

  it("says so at once if the server's too slow, though the browser doesn't seem to be waiting", () => {
    const waiting = waited(100, { readyState: 4, currentTime: 540 });
    expect([waiting.isLong, waiting.isStuck]).toEqual([false, false]);
    waiting.tooSlow = "play the original";
    expect([waiting.isLong, waiting.isStuck]).toEqual([true, true]);
    expect(waiting.words).toBe("Your server can't convert this video fast enough to play it");
    // There's no use in the start if that has to be converted too
    waiting.tooSlow = "nothing";
    expect([waiting.isLong, waiting.isStuck]).toEqual([true, false]);
    waiting.tooSlow = "lower the quality";
    expect(waiting.isStuck).toBe(false);
    expect(waiting.words).toBe("Your server can't keep up. Try a lower quality, under More");
  });

  it("offers the start after a while, unless that's where it is", () => {
    expect(waited(13_000, seeking).isStuck).toBe(true);
    expect(waited(11_000, seeking).isStuck).toBe(false);
    expect(waited(13_000, { currentTime: 540 }).isStuck).toBe(true);
    expect(waited(20_000, { seeking: true }, 50).isStuck).toBe(false);
    expect(waited(20_000, {}).isStuck).toBe(false);
  });

  // What Firefox 162 on a Mac said of videos with only such keyframes, and of others over slow connections
  it.each<[string, boolean, Parameters<typeof asVideo>[0], number]>([
    ["more keeps arriving, but none of it's for there", true, { loaded: [[0, 0.7]] }, 15],
    ["it's all there already", true, { loaded: [[0, 600]], networkState: 1 }, 0],
    [
      "what's there is still arriving",
      false,
      {
        loaded: [
          [0, 0.3],
          [540, 540.3],
        ],
      },
      15,
    ],
    ["what leads up to there is still arriving", false, { loaded: [[532, 535]] }, 15],
    [
      "there's enough there, and the rest of the file is still arriving",
      true,
      {
        loaded: [
          [0, 87],
          [533, 544],
        ],
      },
      15,
    ],
    ["there's enough there, as it's near the end", true, { loaded: [[533, 541]], duration: 541 }, 15],
    ["nothing's arriving", false, { loaded: [[0, 0.7]] }, 1],
  ])("offers the start sooner only if it's the seeking that's slow: %s", (_, isSlow, state, arrivals) => {
    expect(waited(3900, { ...seeking, ...state }, arrivals).isStuck).toBe(false);
    expect(waited(4100, { ...seeking, ...state }, arrivals).isStuck).toBe(isSlow);
    const { words } = waited(4100, { ...seeking, ...state }, arrivals);
    expect(words).toBe(isSlow ? "Your browser is slow to get to 9:00 in this video (4 s so far)" : "Loading...");
  });

  it("gives the browser a moment to get there once there's enough", () => {
    const waiting = new Waiting();
    const connecting = { ...seeking, loaded: [[533, 541]] as [number, number][] };
    const video = asVideo(connecting);
    waiting.frame(video, 0, 540);
    waiting.frame(video, 3900, 540);
    Object.assign(video, { buffered: asVideo({ loaded: [[533, 544]] }).buffered });
    for (const now of [3950, 4900]) waiting.frame(video, now, 540);
    expect(waiting.isSlowSeek).toBe(false);
    waiting.frame(video, 4960, 540);
    expect(waiting.isSlowSeek).toBe(true);
  });

  it("says so if the browser plays it with no picture, unless it's being converted", () => {
    const play = (isConverted: boolean) => {
      const waiting = new Waiting();
      const video = asVideo({ readyState: 4, currentTime: 540, videoWidth: 960 });
      Object.assign(video, { requestVideoFrameCallback: () => {} });
      const canvas = { getContext: () => ({ drawImage: () => {}, getImageData: () => ({ data: [2, 0, 2, 255] }) }) };
      const make = vi.spyOn(document, "createElement").mockReturnValue(canvas as unknown as HTMLCanvasElement);
      for (let now = 0; now <= 11_000; now += 100) {
        Object.assign(video, { currentTime: 540 + now / 1000 });
        waiting.frame(video, now, video.currentTime, isConverted);
      }
      make.mockRestore();
      return waiting;
    };
    const waiting = play(false);
    expect([waiting.isBrowsers, waiting.isLong, waiting.isStuck, waiting.isLoading]).toEqual([true, true, true, false]);
    expect(waiting.words).toBe("Your browser can't show the picture for this part of the video");
    expect(play(true).isBrowsers).toBe(false);
  });

  it("never puts it down to the seeking once it's being converted", () => {
    const waiting = new Waiting();
    const video = asVideo({ seeking: true, loaded: [[0, 600]], networkState: 1 });
    for (const now of [0, 5000]) waiting.frame(video, now, 540, true);
    expect([waiting.isSlowSeek, waiting.isStuck]).toEqual([false, false]);
    waiting.frame(video, 13_000, 540, true);
    expect(waiting.isStuck).toBe(true);
  });

  it("says it's the server that's being waited for, once it's being converted", () => {
    const waiting = new Waiting();
    const video = asVideo({ seeking: false });
    for (const now of [0, 8000]) waiting.frame(video, now, 540, true);
    expect(waiting.words).toBe("Your server is converting the video from 9:00 (8 s so far)");
    Object.assign(video, { currentTime: 20 });
    for (const now of [9000, 16_000]) waiting.frame(video, now, 560, true);
    expect(waiting.words).toBe("Waiting for your server to convert more of the video (7 s so far)");
  });

  it("notices that what's being converted has stopped, though the browser says it's ready", () => {
    const waiting = new Waiting();
    const play = (video: HTMLVideoElement, from: number, ms: number, isConverted = true) => {
      for (let now = from; now <= from + ms; now += 500) waiting.frame(video, now, 560, isConverted);
      return waiting.isHeld;
    };
    const ready = { readyState: 4, currentTime: 20 };
    const video = asVideo(ready);
    expect(play(video, 0, 2000)).toBe(false);
    expect(play(video, 2500, 1000)).toBe(true);
    expect([waiting.isLoading, waiting.isLong, waiting.isStuck]).toEqual([true, true, false]);
    expect(waiting.words).toBe("Waiting for your server to convert more of the video (3 s so far)");
    Object.assign(video, { currentTime: 20.1 });
    expect(play(video, 4000, 0)).toBe(false);
    // Nor is it if it's paused, isn't being converted, or nothing was drawn meanwhile
    expect(play(asVideo({ ...ready, paused: true }), 5000, 5000)).toBe(false);
    expect(play(asVideo(ready), 10_500, 5000, false)).toBe(false);
    waiting.frame(video, 20_000, 560, true);
    waiting.frame(video, 30_000, 560, true);
    expect(waiting.isHeld).toBe(false);
  });

  it("starts again once it's being converted", () => {
    const waiting = waited(5000, { ...seeking, loaded: [[0, 600]], networkState: 1 });
    expect(waiting.isStuck).toBe(true);
    waiting.frame(asVideo(seeking), 5016, 540, true);
    expect([waiting.isSlowSeek, waiting.isStuck, waiting.isLong]).toEqual([false, false, false]);
  });

  it("starts again if it's sent somewhere else, or once it's loaded", () => {
    for (const between of [{ seeking: true, currentTime: 600 }, { readyState: 4 }]) {
      const waiting = waited(20_000, seeking);
      waiting.frame(asVideo(between), 20_016, between.currentTime ?? 540);
      expect(waiting.isLong).toBe(false);
      waiting.frame(asVideo(seeking), 20_048, 540);
      expect(waiting.isLong).toBe(false);
    }
  });
});
