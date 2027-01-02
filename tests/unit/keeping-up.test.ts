import { expect, it } from "vitest";
import { KeepingUp } from "../../src/keeping-up.ts";

/** Plays for some seconds, going on by this much of each. @returns What it said */
function play(up: KeepingUp, seconds: number, speed: number, { from = 0, src = "a", rate = 1, startsAfter = 0 } = {}) {
  const said: number[] = [];
  for (let ms = 0; ms <= seconds * 1000; ms += 100) {
    // A few seconds come at a time, and the time jumps along with them
    const loaded = Math.floor((Math.max(0, ms / 1000 - startsAfter) * speed) / 4) * 4;
    const time = speed < 1 ? loaded : Math.max(0, ms / 1000 - startsAfter) * rate;
    const found = up.frame({ src, time, loaded, rate }, from * 1000 + ms);
    if (found?.isSlow) said.push(found.speed);
  }
  return said;
}

it("says how fast it is once it's fallen behind", () => {
  const [speed] = play(new KeepingUp(), 30, 0.5);
  expect(speed).toBeCloseTo(0.5);
  // However long that took to start
  expect(play(new KeepingUp(), 60, 0.5, { startsAfter: 30 })[0]).toBeCloseTo(0.5);
});

it("says nothing while it keeps up, however long that took to start", () => {
  expect(play(new KeepingUp(), 60, 1, { startsAfter: 20 })).toEqual([]);
});

it("doesn't count being paused, or going somewhere else", () => {
  expect(play(new KeepingUp(), 60, 0.5, { rate: 0 })).toEqual([]);
  const up = new KeepingUp();
  expect(play(up, 10, 0.5)).toEqual([]);
  expect(play(up, 10, 0.5, { from: 10.1, src: "b" })).toEqual([]);
  up.startAfresh();
  expect(play(up, 11, 0.5, { from: 20.2, src: "b" })).toEqual([]);
});
