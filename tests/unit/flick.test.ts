import { describe, expect, it } from "vitest";
import { type Flick, FlickDetector } from "../../src/flick.ts";
import { aboutX, aboutY, DEGREES, multiply, offsetFrom, type Quaternion } from "../../src/quaternion.ts";

const eased = (part: number) => (1 - Math.cos(Math.PI * part)) / 2;

/** Moves through [left, up] places in degrees, taking so many ms for each, easing in and out as a head does */
function flicksIn(path: { to: [number, number]; ms: number }[], posture: Quaternion = [0, 0, 0, 1]): Flick[] {
  const detector = new FlickDetector();
  const flicks: Flick[] = [];
  let at = 0;
  let from: [number, number] = [0, 0];
  for (const { to, ms } of path) {
    const steps = Math.round(ms / 16);
    for (let i = 1; i <= steps; i++) {
      const part = eased(i / steps);
      const [left, up] = [from[0] + (to[0] - from[0]) * part, from[1] + (to[1] - from[1]) * part];
      at += 16;
      const head = multiply(posture, multiply(aboutY(left * DEGREES), aboutX(up * DEGREES)));
      const found = detector.add(head, at);
      if (found) flicks.push(found.flick);
    }
    from = to;
  }
  return flicks;
}
const still = { to: [0, 0] as [number, number], ms: 500 };
const flick = (left: number, up = 0, ms = 200) => [
  { to: [left, up] as [number, number], ms },
  { to: [0, 0] as [number, number], ms },
];

describe("flicks of the head", () => {
  it("tells left, right and nods apart", () => {
    expect(flicksIn([still, ...flick(25), still])).toEqual(["left"]);
    expect(flicksIn([still, ...flick(-25), still])).toEqual(["right"]);
    expect(flicksIn([still, ...flick(0, 20), still])).toEqual(["nod"]);
    expect(flicksIn([still, ...flick(0, -20), still])).toEqual(["nod"]);
  });

  it("takes smaller, slower and less straight nods than it does flicks to the side", () => {
    expect(flicksIn([still, ...flick(0, 8), still])).toEqual(["nod"]);
    expect(flicksIn([still, ...flick(0, -15, 420), still])).toEqual(["nod"]);
    expect(flicksIn([still, ...flick(10, 15), still])).toEqual(["nod"]);
    expect(flicksIn([still, ...flick(8, 0), still])).toEqual([]);
    expect(flicksIn([still, ...flick(15, 0, 420), still])).toEqual([]);
    expect(flicksIn([still, ...flick(15, 10), still])).toEqual([]);
  });

  it("doesn't take looking down for a nod", () => {
    const down = (ms: number) => ({ to: [0, -25] as [number, number], ms });
    expect(flicksIn([still, down(400), down(900), { to: [0, 0], ms: 400 }, still])).toEqual([]);
    expect(flicksIn([still, ...flick(0, 4), still])).toEqual([]);
  });

  it("works lying on your back", () => {
    expect(flicksIn([still, ...flick(25), still], aboutX(85 * DEGREES))).toEqual(["left"]);
  });

  it("tells where the head was before, however far apart the frames are", () => {
    const nod = (ms: number) => (ms < 0 || ms > 360 ? 0 : -20 * eased(ms / 180));
    for (const frame of [16, 33, 60, 90]) {
      for (let first = 0; first < frame; first += 4) {
        const detector = new FlickDetector();
        let from: Quaternion | undefined;
        for (let at = first - 10 * frame; at < 600; at += frame) {
          from ??= detector.add(aboutX(nod(at) * DEGREES), at)?.from;
        }
        expect(from).toBeDefined();
        expect(Math.abs(offsetFrom([0, 0, 0, 1], from ?? [0, 0, 0, 1]).up)).toBeLessThan(1);
      }
    }
  });

  it("tells where the head was before, even if a frame takes long just as it starts", () => {
    const nod = (ms: number) => (ms < 0 || ms > 360 ? 0 : 20 * eased(ms / 180));
    for (const stall of [150, 250, 450, 800]) {
      for (let first = 20; first <= 120; first += 10) {
        const detector = new FlickDetector();
        let from: Quaternion | undefined;
        for (let at = -500; at <= 0; at += 16) detector.add([0, 0, 0, 1], at + first - stall);
        for (let at = first; at < 600; at += 16) from ??= detector.add(aboutX(nod(at) * DEGREES), at)?.from;
        expect(from).toBeDefined();
        expect(Math.abs(offsetFrom([0, 0, 0, 1], from ?? [0, 0, 0, 1]).up)).toBeLessThan(1);
      }
    }
  });

  it("tells where the head was before, even if it's given where the head was a while before a late frame", () => {
    // Slow enough at 299 and 359 to look like the end of a movement
    const moves: [number, number][][] = [
      [
        [134, 0],
        [156, 0.8],
        [174, 3],
        [299, 5.5],
        [343, 20],
        [364, 17.2],
        [461, 14.2],
        [491, 0.5],
      ],
      [
        [84, 0],
        [107, 0.7],
        [124, 2.9],
        [145, 5.3],
        [163, 8.8],
        [359, 12],
        [377, 20],
        [443, 19.5],
        [609, 11.1],
        [730, 0],
      ],
    ];
    for (const move of moves) {
      const detector = new FlickDetector();
      for (let at = -500; at < 80; at += 16) detector.add([0, 0, 0, 1], at);
      const found = move.map(([at, up]) => detector.add(aboutX(up * DEGREES), at)).find((flick) => flick);
      expect(found?.flick).toBe("nod");
      expect(Math.abs(offsetFrom([0, 0, 0, 1], found?.from ?? aboutX(1)).up)).toBeLessThan(1);
    }
  });

  it("counts one that comes back too far once", () => {
    const tooFar = [{ to: [25, 0] as [number, number], ms: 200 }, { to: [-12, 0] as [number, number], ms: 220 }, still];
    expect(flicksIn([still, ...tooFar])).toEqual(["left"]);
  });

  it("counts two in a row", () => {
    expect(flicksIn([still, ...flick(-25), still, ...flick(-25), still])).toEqual(["right", "right"]);
  });

  it("is ready for a nod soon after looking somewhere else", () => {
    const back = [
      { to: [22, 0] as [number, number], ms: 300 },
      { to: [22, 0] as [number, number], ms: 600 },
    ];
    const ahead = [
      { to: [0, 0] as [number, number], ms: 300 },
      { to: [0, 0] as [number, number], ms: 200 },
    ];
    expect(flicksIn([still, ...back, ...ahead, ...flick(0, 15), still])).toEqual(["nod"]);
  });

  it("notices a flick straight after looking around", () => {
    for (const ms of [500, 700, 900, 1200]) {
      const around = [
        { to: [40, 0] as [number, number], ms: 700 },
        { to: [0, 0] as [number, number], ms },
      ];
      expect(flicksIn([still, ...around, ...flick(-25, 0, 180), still]).slice(-1)).toEqual(["right"]);
      expect(flicksIn([still, { to: [40, 0], ms: 900 }, { to: [0, 0], ms: 900 }, still])).toEqual([]);
    }
  });

  it("notices a flick straight after looking around, however uneven the frames are", () => {
    // The same uneven frames every time
    let seed = 1;
    const random = () => {
      seed = (seed * 48271) % 2147483647;
      return seed / 2147483647;
    };
    const moves: [left: number, ms: number][] = [
      [0, 500],
      [40, 700],
      [0, 900],
      [0, 68],
      [-25, 180],
      [0, 180],
      [0, 500],
    ];
    const leftAt = (at: number) => {
      let [from, start] = [0, 0];
      for (const [to, ms] of moves) {
        if (at < start + ms) return from + (to - from) * eased((at - start) / ms);
        [from, start] = [to, start + ms];
      }
      return from;
    };
    const length = moves.reduce((total, [, ms]) => total + ms, 0);
    for (let i = 0; i < 2000; i++) {
      const detector = new FlickDetector();
      const flicks: Flick[] = [];
      for (let at = 0; at < length; at += 1 + random() * 29) {
        const found = detector.add(aboutY(leftAt(at) * DEGREES), at);
        if (found) flicks.push(found.flick);
      }
      expect(flicks).toEqual(["right"]);
    }
  });

  it("ignores looking around, however far", () => {
    expect(
      flicksIn([still, { to: [50, 0], ms: 300 }, { to: [50, 0], ms: 900 }, { to: [0, 0], ms: 300 }, still]),
    ).toEqual([]);
    expect(flicksIn([still, ...flick(40, 0, 900), still])).toEqual([]);
    expect(flicksIn([still, ...flick(5, 0, 90), still])).toEqual([]);
    expect(flicksIn([still, ...flick(20, 20), still])).toEqual([]);
  });
});
