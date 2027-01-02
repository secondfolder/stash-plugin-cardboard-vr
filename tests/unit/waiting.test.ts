import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canBeSlowToSeek, Waiting } from "../../src/waiting.ts";

// The tests' page has no such numbers
beforeEach(() => void vi.stubGlobal("HTMLMediaElement", { HAVE_FUTURE_DATA: 3 }));
afterEach(() => void vi.unstubAllGlobals());

const LOADING = { seeking: false, currentTime: 0, readyState: 1, paused: false, ended: false, error: null };
const asVideo = (state: object) => ({ ...LOADING, ...state }) as unknown as HTMLVideoElement;

function waited(ms: number, state: object, slowToSeek = false): Waiting {
  const waiting = new Waiting(slowToSeek);
  for (const now of [0, ms]) waiting.frame(asVideo(state), now);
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

  it("says that Firefox can be slow, once it has been", () => {
    expect(waited(8000, seeking, true).words).toMatch(/^Still getting/);
    expect(waited(20_000, seeking, true).words).toBe(
      "Firefox can take minutes to get to 9:00 in some videos (20 s so far)",
    );
    expect(waited(20_000, {}, true).words).toMatch(/^Still waiting/);
  });

  it("only offers the start if it's stuck on the way to somewhere else", () => {
    expect(waited(20_000, seeking).isStuck).toBe(true);
    expect(waited(10_500, seeking).isStuck).toBe(false);
    expect(waited(20_000, { seeking: true }).isStuck).toBe(false);
    expect(waited(20_000, {}).isStuck).toBe(false);
  });

  it("starts again if it's sent somewhere else, or once it's loaded", () => {
    for (const between of [{ seeking: true, currentTime: 600 }, { readyState: 4 }]) {
      const waiting = waited(20_000, seeking);
      waiting.frame(asVideo(between), 20_016);
      expect(waiting.isLong).toBe(false);
      waiting.frame(asVideo(seeking), 20_032);
      expect(waiting.isLong).toBe(false);
    }
  });

  it("knows Firefox on a Mac from other browsers", () => {
    const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:162.0) Gecko/20100101 Firefox/162.0";
    expect(canBeSlowToSeek(mac)).toBe(true);
    expect(canBeSlowToSeek(`${mac} (Android; Mobile)`)).toBe(true);
    expect(canBeSlowToSeek("Mozilla/5.0 (Android 16; Mobile; rv:162.0) Gecko/162.0 Firefox/162.0")).toBe(false);
    expect(
      canBeSlowToSeek("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15"),
    ).toBe(false);
  });
});
