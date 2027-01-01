import { describe, expect, it } from "vitest";
import { fastestFor, speedFor, type Windable, Winder } from "../../src/winder.ts";

/** A player that can only play up to so fast */
function makePlayer(fastest: number, duration = 600) {
  const state = { time: 100, rate: 1, paused: false };
  const player = {
    currentTime: (to?: number) => {
      if (to !== undefined) state.time = to;
      return state.time;
    },
    playbackRate: (to?: number) => {
      if (to !== undefined) state.rate = to;
      return state.rate;
    },
    duration: () => duration,
    paused: () => state.paused,
    pause: () => {
      state.paused = true;
    },
    play: async () => {
      state.paused = false;
    },
    seeking: () => false,
  } as Windable;
  const windFor = (winder: Winder, speed: number, seconds: number, from: number) => {
    for (let ms = 0; ms < seconds * 1000; ms += 20) {
      winder.wind(speed, from + ms);
      if (!state.paused) state.time += Math.min(state.rate, fastest) * 0.02;
    }
  };
  return { state, player, windFor };
}

describe("winding", () => {
  it("goes faster the further you look, and normally in the middle", () => {
    expect(speedFor(0, 32)).toBe(1);
    expect(speedFor(-5, 32)).toBe(1);
    expect(speedFor(7, 32)).toBeCloseTo(2);
    expect(speedFor(35, 32)).toBeCloseTo(32);
    expect(speedFor(90, 32)).toBeCloseTo(32);
    expect(speedFor(-20, 32)).toBeLessThan(speedFor(-10, 32));
  });

  it("gets through the whole video in 10 seconds at its fastest, however long it is", () => {
    expect(speedFor(35, fastestFor(3600))).toBeCloseTo(360);
    expect(speedFor(-35, fastestFor(600))).toBeCloseTo(-60);
    // Still faster than playing, for very short ones
    expect(speedFor(35, fastestFor(5))).toBe(2);
    expect([fastestFor(Number.NaN), fastestFor(0), fastestFor(Infinity)]).toEqual([32, 32, 32]);

    const { state, player, windFor } = makePlayer(16);
    const winder = new Winder(player);
    windFor(winder, fastestFor(600), 5, 0);
    expect(winder.time).toBeCloseTo(100 + 300, -1);
    expect(Math.abs(state.time - 400)).toBeLessThan(20);
  });

  it("goes backwards, stops at the start, and then plays on as before", () => {
    const { state, player, windFor } = makePlayer(2);
    const winder = new Winder(player);
    windFor(winder, -10, 3, 0);
    expect(winder.time).toBeCloseTo(70, 0);
    expect(Math.abs(state.time - 70)).toBeLessThan(3);
    windFor(winder, -32, 5, 3000);
    expect(winder.time).toBe(0);
    expect(state.time).toBe(0);
    winder.stop();
    expect(state).toMatchObject({ paused: false, rate: 1, time: 0 });
  });

  it("jumps along when the browser can't play that fast", () => {
    const { state, player, windFor } = makePlayer(2);
    const winder = new Winder(player);
    windFor(winder, 16, 5, 0);
    // The first second is lost to finding out
    expect(winder.time).toBeGreaterThan(100 + 16 * 3.5);
    expect(state.time).toBeGreaterThan(100 + 16 * 3);
    expect(state.paused).toBe(true);
  });

  it("jumps along in a video that doesn't say how long it is", () => {
    for (const duration of [Number.NaN, 0, Infinity]) {
      const { state, player, windFor } = makePlayer(2, duration);
      const winder = new Winder(player);
      windFor(winder, 32, 2, 0);
      expect(state.time).toBeGreaterThan(150);
      const before = state.time;
      windFor(winder, -10, 1, 2000);
      expect(state.time).toBeGreaterThan(before - 15);
      expect(state.time).toBeLessThan(before);
    }
  });

  it("plays fast when the browser can", () => {
    const { state, player, windFor } = makePlayer(16);
    windFor(new Winder(player), 8, 3, 0);
    expect(state).toMatchObject({ paused: false, rate: 8 });
    expect(state.time).toBeCloseTo(124, 0);
  });

  it("leaves a paused video paused", () => {
    const { state, player, windFor } = makePlayer(16);
    state.paused = true;
    const winder = new Winder(player);
    windFor(winder, 4, 1, 0);
    winder.stop();
    expect(state).toMatchObject({ paused: true, rate: 1 });
  });
});
