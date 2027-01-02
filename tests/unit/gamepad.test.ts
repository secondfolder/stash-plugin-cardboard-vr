import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GamepadControls } from "../../src/gamepad.ts";
import type { VideoActions } from "../../src/video-actions.ts";

let axes: number[];
beforeEach(() => {
  axes = [0, 0, 0, 0];
  Object.defineProperty(navigator, "getGamepads", { value: () => [null, { axes }], configurable: true });
});
afterEach(() => {
  Reflect.deleteProperty(navigator, "getGamepads");
});

function setUp(has = { hasNext: true, hasPrevious: true }) {
  let [time, rate, paused] = [100, 1, false];
  const player = {
    currentTime: (to?: number) => {
      if (to !== undefined) time = to;
      return time;
    },
    playbackRate: (to?: number) => {
      if (to !== undefined) rate = to;
      return rate;
    },
    duration: () => 600,
    paused: () => paused,
    pause: () => {
      paused = true;
    },
    play: async () => {
      paused = false;
    },
    seeking: () => false,
  };
  const actions = { player, span: { from: 0, to: 600 }, next: vi.fn(), previous: vi.fn(), ...has };
  const speeds: number[] = [];
  const say = vi.fn();
  const starting = vi.fn();
  const controls = new GamepadControls(
    actions as unknown as VideoActions,
    starting,
    (speed) => speeds.push(speed),
    say,
  );
  let now = 0;
  const push = (x: number, y: number, frames = 1) => {
    axes = [0, 0, x, y];
    for (let i = 0; i < frames; i++) {
      now += 16;
      controls.frame(now);
    }
  };
  return { actions, speeds, say, push, starting, state: () => ({ rate, paused }) };
}

describe("a gamepad's right stick", () => {
  it("winds faster the further it's pushed sideways, up to as fast as looking does", () => {
    const { push, speeds, state } = setUp();
    push(0.1, 0);
    expect(speeds).toEqual([]);
    push(0.5, 0);
    push(1, 0);
    push(-1, 0);
    expect(speeds[0]).toBeGreaterThan(2);
    expect(speeds[0]).toBeLessThan(15);
    expect(speeds.slice(1)).toEqual([60, -60]);
    push(0, 0);
    expect(state()).toEqual({ rate: 1, paused: false });
  });

  it("changes video once for each push nearly all the way", () => {
    const { push, actions, speeds } = setUp();
    push(0, 0.7, 5);
    expect(actions.next).not.toHaveBeenCalled();
    push(0.1, 0.95, 20);
    // On its way back, off to one side
    push(0.6, 0.3, 3);
    expect(actions.next).toHaveBeenCalledTimes(1);
    expect(speeds).toEqual([]);
    push(0, 0);
    push(0, -1, 5);
    expect(actions.previous).toHaveBeenCalledTimes(1);
  });

  it("stops winding with the head before changing video", () => {
    const { push, actions, starting } = setUp();
    push(0, 1);
    expect(starting).toHaveBeenCalledBefore(actions.next);
  });

  it("says so when there's no other video, and does nothing without a gamepad", () => {
    const { push, actions, say } = setUp({ hasNext: false, hasPrevious: false });
    push(0, 1);
    expect(actions.next).not.toHaveBeenCalled();
    expect(say).toHaveBeenCalledWith("No next video", expect.any(Number));
    Object.defineProperty(navigator, "getGamepads", { value: undefined, configurable: true });
    push(0, 0);
  });
});
