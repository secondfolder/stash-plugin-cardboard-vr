import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { leaveToResume, toBeResumed, stayAt, takeResume, tapMessage } from "../../src/resume.ts";

/** Plays on as time goes by */
function playerAt(time: number) {
  const state = { time, seeking: false, readyState: 4 };
  setInterval(() => {
    if (state.readyState >= 2) state.time += 0.1;
  }, 100);
  const player = {
    currentTime: vi.fn((to?: number) => {
      if (to !== undefined) state.time = to;
      return state.time;
    }),
    seeking: () => state.seeking,
    readyState: () => state.readyState,
  };
  const seeks = () => player.currentTime.mock.calls.filter(([to]) => to !== undefined).length;
  return { state, player: player as unknown as Parameters<typeof stayAt>[0], seeks };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  sessionStorage.clear();
});

describe("stayAt", () => {
  it("puts the video back if it's moved after it's started", async () => {
    const { state, player } = playerAt(20);
    void stayAt(player, 20, () => true);
    await vi.advanceTimersByTimeAsync(500);
    state.time = 0;
    await vi.advanceTimersByTimeAsync(300);
    expect(state.time).toBeGreaterThan(20);
  });

  it("puts the video back if it only said it was there until it had loaded", async () => {
    const { state, player } = playerAt(20);
    state.readyState = 0;
    void stayAt(player, 20, () => true);
    await vi.advanceTimersByTimeAsync(3000);
    Object.assign(state, { readyState: 4, time: 0 });
    await vi.advanceTimersByTimeAsync(300);
    expect(state.time).toBeGreaterThan(20);
  });

  it("lets it finish going there", async () => {
    const { state, player, seeks } = playerAt(0);
    state.seeking = true;
    void stayAt(player, 20, () => true);
    await vi.advanceTimersByTimeAsync(2000);
    expect(seeks()).toBe(0);
  });

  it("leaves the viewer to go elsewhere once it's stayed there", async () => {
    const { state, player, seeks } = playerAt(20);
    void stayAt(player, 20, () => true);
    await vi.advanceTimersByTimeAsync(1500);
    state.time = 200;
    await vi.advanceTimersByTimeAsync(3000);
    expect(seeks()).toBe(0);
  });

  it("leaves the next video alone", async () => {
    const { state, player, seeks } = playerAt(20);
    let wanted = true;
    void stayAt(player, 20, () => wanted);
    await vi.advanceTimersByTimeAsync(300);
    wanted = false;
    state.time = 0;
    await vi.advanceTimersByTimeAsync(3000);
    expect(seeks()).toBe(0);
  });

  it("gives up if it never gets there", async () => {
    const { state, player, seeks } = playerAt(0);
    const moving = setInterval(() => {
      state.time = 0;
    }, 10);
    void stayAt(player, 20, () => true);
    await vi.advanceTimersByTimeAsync(11_000);
    const before = seeks();
    expect(before).toBeGreaterThan(0);
    await vi.advanceTimersByTimeAsync(3000);
    expect(seeks()).toBe(before);
    clearInterval(moving);
  });
});

describe("what's left to go on with", () => {
  const left = { scene: "1", time: 20, paused: false, muted: true };

  it("is only used once", () => {
    leaveToResume(left);
    expect(takeResume()).toEqual(left);
    expect(takeResume()).toBeUndefined();
  });

  it("is forgotten after a minute", () => {
    leaveToResume(left);
    vi.advanceTimersByTime(60_000);
    expect(takeResume()).toBeUndefined();
  });

  it("knows the types an older version left, or that there was one", () => {
    const leave = (as: string) => leaveToResume({ ...left, as } as Parameters<typeof leaveToResume>[0]);
    leave("Fisheye LR");
    expect(takeResume()?.as).toBe("Fisheye190 LR");
    leave("Something LR");
    expect(takeResume()?.as).toBe("unknown");
  });
});

describe("saying what a tap is for", () => {
  const nothing = { still: false, silenced: false, sleeps: false };
  it("only mentions sound if there would be some", () => {
    expect(tapMessage({ ...nothing, silenced: true })).toBe("Tap the screen for sound");
    expect(tapMessage({ ...nothing, silenced: true, still: true })).toBe("Tap the screen for head tracking and sound");
    expect(tapMessage({ ...nothing, still: true, sleeps: true })).toBe("Tap the screen for head tracking");
  });

  it("says nothing when there's nothing to tap for", () => {
    expect(tapMessage(nothing)).toBeUndefined();
    expect(tapMessage({ ...nothing, sleeps: true })).toBe("Tap the screen to keep it on");
  });
});

it("says what our own page is to show, and leaves it for the player", () => {
  expect(toBeResumed()?.link).toBeUndefined();
  const resume = { scene: "1", time: 5, paused: false, muted: false, link: "/scenes/1?qfp=1" };
  leaveToResume(resume);
  expect(toBeResumed()?.link).toBe("/scenes/1?qfp=1");
  expect(takeResume()).toEqual(resume);
  expect(toBeResumed()?.link).toBeUndefined();
});
