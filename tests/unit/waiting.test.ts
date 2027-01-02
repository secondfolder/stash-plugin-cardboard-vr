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
    ["nothing's arriving", false, { loaded: [[0, 0.7]] }, 1],
  ])("offers the start sooner only if it's the seeking that's slow: %s", (_, isSlow, state, arrivals) => {
    expect(waited(3900, { ...seeking, ...state }, arrivals).isStuck).toBe(false);
    expect(waited(4100, { ...seeking, ...state }, arrivals).isStuck).toBe(isSlow);
    const { words } = waited(4100, { ...seeking, ...state }, arrivals);
    expect(words).toBe(isSlow ? "Your browser is slow to get to 9:00 in this video (4 s so far)" : "Loading...");
  });

  it("never puts it down to the seeking once it's being converted", () => {
    const waiting = new Waiting();
    const video = asVideo({ seeking: true, loaded: [[0, 600]], networkState: 1 });
    for (const now of [0, 5000]) waiting.frame(video, now, 540, true);
    expect([waiting.isSlowSeek, waiting.isStuck]).toEqual([false, false]);
    waiting.frame(video, 13_000, 540, true);
    expect(waiting.isStuck).toBe(true);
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
