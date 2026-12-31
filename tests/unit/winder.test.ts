import { describe, expect, it } from "vitest";
import { speedFor, type Windable, Winder } from "../../src/winder.ts";

/** A player that can only play up to so fast */
function makePlayer(fastest: number) {
  const state = { time: 100, rate: 1, paused: false };
  const player = {
    currentTime: (to?: number) => (to === undefined ? state.time : void (state.time = to)),
    playbackRate: (to?: number) => (to === undefined ? state.rate : void (state.rate = to)),
    duration: () => 600,
    paused: () => state.paused,
    pause: () => void (state.paused = true),
    play: async () => void (state.paused = false),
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
    expect(speedFor(0)).toBe(1);
    expect(speedFor(-5)).toBe(1);
    expect(speedFor(7)).toBeCloseTo(2);
    expect(speedFor(35)).toBeCloseTo(32);
    expect(speedFor(90)).toBeCloseTo(32);
    expect(speedFor(-20)).toBeLessThan(speedFor(-10));
  });

  it("goes backwards, stops at the start, and then plays on as before", () => {
    const { state, player, windFor } = makePlayer(2);
    const winder = new Winder(player);
    windFor(winder, -10, 3, 0);
    expect(winder.time).toBeCloseTo(70, 0);
    windFor(winder, -32, 5, 3000);
    expect(winder.time).toBe(0);
    winder.stop();
    expect(state).toMatchObject({ paused: false, rate: 1, time: 0 });
  });

  it("jumps along when the browser can't play that fast", () => {
    const { state, player, windFor } = makePlayer(2);
    const winder = new Winder(player);
    windFor(winder, 16, 5, 0);
    // The first second is lost to finding out
    expect(winder.time).toBeGreaterThan(100 + 16 * 3.5);
    expect(state.paused).toBe(true);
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
