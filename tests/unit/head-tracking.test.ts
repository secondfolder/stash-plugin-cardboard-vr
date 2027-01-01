import { describe, expect, it } from "vitest";
import { HeadTracker } from "../../src/head-tracking.ts";
import { aboutX, aboutY, aboutZ, angleBetween, DEGREES, forward, multiply } from "../../src/quaternion.ts";

/** What an iPhone 15 Pro shows of the video in a standard Cardboard */
const REACH = { up: 52, down: 51 };

/** A head turned left and tilted up, in degrees */
const head = (left: number, up = 0, lean = 0) =>
  multiply(multiply(aboutY(left * DEGREES), aboutX(up * DEGREES)), aboutZ(lean * DEGREES));

const facing = (camera: ReturnType<typeof head>) => {
  const [x, y, z] = forward(camera);
  return { left: Math.atan2(-x, -z) / DEGREES, up: Math.asin(y) / DEGREES };
};

/** Moves smoothly, as the phone reports it, and returns where the camera ends up facing */
function sweep(tracker: HeadTracker, from: [number, number], to: [number, number], reach: typeof REACH | undefined) {
  let camera = head(0);
  for (let i = 0; i <= 200; i++) {
    const at = (k: 0 | 1) => from[k] + ((to[k] - from[k]) * i) / 200;
    camera = tracker.camera(head(at(0), at(1)), reach);
  }
  return facing(camera);
}

/** The same "random" numbers each time */
function random(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

describe("head tracking", () => {
  it("shows the video's centre straight ahead after recentring, whichever way that is", () => {
    const tracker = new HeadTracker();
    tracker.recentre(head(130));
    const { left, up } = facing(tracker.camera(head(130), REACH));
    expect(left).toBeCloseTo(0);
    expect(up).toBeCloseTo(0);
  });

  it("turns, looks up and leans exactly as far as the head does", () => {
    const tracker = new HeadTracker();
    tracker.recentre(head(130));
    expect(angleBetween(tracker.camera(head(160, 20, 15)), head(30, 20, 15))).toBeCloseTo(0);
  });

  it("keeps the horizon level when recentred while looking down", () => {
    const tracker = new HeadTracker();
    tracker.recentre(head(40, -30));
    const { left, up } = facing(tracker.camera(head(40, -30)));
    expect(left).toBeCloseTo(0);
    expect(up).toBeCloseTo(-30);
  });

  it("can put the video's centre overhead, for lying down", () => {
    const tracker = new HeadTracker();
    tracker.recentre(head(40, 60), false);
    const { left, up } = facing(tracker.camera(head(40, 60)));
    expect(left).toBeCloseTo(0);
    expect(up).toBeCloseTo(0);
  });

  it("keeps the old heading when recentred while looking straight up", () => {
    const tracker = new HeadTracker();
    tracker.recentre(head(40));
    tracker.recentre(head(200, 89));
    expect(facing(tracker.camera(head(40))).left).toBeCloseTo(0);
  });
});

describe("dragging a 180° video by its edge", () => {
  it("stops at the edge sideways, and gives way at once when turning back", () => {
    const tracker = new HeadTracker();
    expect(sweep(tracker, [0, 0], [150, 0], REACH).left).toBeCloseTo(90);
    expect(sweep(tracker, [150, 0], [60, 0], REACH).left).toBeCloseTo(0);
  });

  it("starts as the edge comes into view when looking up or down", () => {
    expect(sweep(new HeadTracker(), [0, 0], [0, 70], REACH).up).toBeCloseTo(90 - REACH.up);
    expect(sweep(new HeadTracker(), [0, 0], [0, -70], REACH).up).toBeCloseTo(REACH.down - 90);
  });

  it("doesn't drag a video that goes all the way round", () => {
    expect(sweep(new HeadTracker(), [0, 0], [150, 0], undefined).left).toBeCloseTo(150);
  });

  it("doesn't slant the video when looking up while facing its side", () => {
    for (const side of [60, 75, 90]) {
      const tracker = new HeadTracker();
      sweep(tracker, [0, 0], [side, 0], REACH);
      sweep(tracker, [side, 0], [side, 80], REACH);
      // Back at the middle, the video would be tilted if it had been slanted
      expect(Math.abs(facing(tracker.camera(head(0), undefined)).up)).toBeLessThan(0.1);
    }
  });

  it("never creeps while the head is still, or moves the video much further than the head", () => {
    const next = random(1);
    let creep = 0;
    let ratio = 0;
    for (let run = 0; run < 200; run++) {
      const tracker = new HeadTracker();
      let at: [number, number] = [0, 0];
      let last = head(0);
      tracker.camera(last, REACH);
      for (let move = 0; move < 6; move++) {
        const from = at;
        const to: [number, number] = [next() * 360 - 180, next() * 178 - 89];
        for (let i = 1; i <= 60; i++) {
          at = [from[0] + ((to[0] - from[0]) * i) / 60, from[1] + ((to[1] - from[1]) * i) / 60];
          const now = head(...at);
          // How the video moved, going by where the camera would be with the head held still
          const before = tracker.camera(last, undefined);
          tracker.camera(now, REACH);
          const after = tracker.camera(last, undefined);
          const moved = angleBetween(last, now) / DEGREES;
          if (moved > 0.05) ratio = Math.max(ratio, angleBetween(before, after) / DEGREES / moved);
          last = now;
        }
        const settled = tracker.camera(last, REACH);
        for (let i = 0; i < 50; i++) tracker.camera(last, REACH);
        creep = Math.max(creep, angleBetween(settled, tracker.camera(last, REACH)) / DEGREES);
      }
    }
    expect(creep).toBeLessThan(0.01);
    // Each of the two directions can go 1.5 times as far. The turn does so along the ground, which is further overhead
    expect(ratio).toBeLessThan(5.5);
  });
});

describe("dragging a big screen by its edges", () => {
  const EDGES = { side: 35, top: 19 };

  /** Goes through [left, up] places, taking so many ms for each, easing in and out. Returns where on the screen it looks */
  function look(tracker: HeadTracker, path: { to: [number, number]; ms: number }[]) {
    let [from, at, camera] = [[0, 0] as [number, number], 0, head(0)];
    for (const { to, ms } of path) {
      for (let i = 1; i <= ms / 16; i++) {
        const part = (1 - Math.cos((Math.PI * i * 16) / ms)) / 2;
        const now = head(from[0] + (to[0] - from[0]) * part, from[1] + (to[1] - from[1]) * part);
        at += 16;
        tracker.dragScreen(now, EDGES, at);
        camera = tracker.camera(now);
      }
      from = to;
    }
    return facing(camera);
  }

  it.each<[string, [number, number], { left: number; up: number }]>([
    ["left", [80, 0], { left: 35, up: 0 }],
    ["right", [-80, 0], { left: -35, up: 0 }],
    ["top", [0, 50], { left: 0, up: 19 }],
    ["bottom", [0, -50], { left: 0, up: -19 }],
    ["corner", [70, 45], { left: 35, up: 19 }],
  ])("brings its %s edge along, and leaves it there", (_, to, edge) => {
    const tracker = new HeadTracker();
    const at = look(tracker, [
      { to, ms: 4000 },
      { to, ms: 600 },
    ]);
    expect(at.left).toBeCloseTo(edge.left, 0);
    expect(at.up).toBeCloseTo(edge.up, 0);
    const still = facing(tracker.camera(head(...to)));
    for (let i = 0; i < 50; i++) tracker.dragScreen(head(...to), EDGES, 10_000 + i * 16);
    expect(facing(tracker.camera(head(...to))).left).toBeCloseTo(still.left, 0);
  });

  it("stays put while looking around on it", () => {
    const tracker = new HeadTracker();
    look(tracker, [
      { to: [30, 15], ms: 1500 },
      { to: [-30, -15], ms: 2500 },
      { to: [0, 0], ms: 1500 },
    ]);
    expect(angleBetween(tracker.camera(head(0)), head(0))).toBeCloseTo(0);
  });

  it("isn't moved by a flick or a nod, though they go past its edges", () => {
    for (const to of [
      [50, 0],
      [-50, 0],
      [0, 30],
      [0, -30],
    ] as [number, number][]) {
      const tracker = new HeadTracker();
      look(tracker, [
        { to: [0, 0], ms: 300 },
        { to, ms: 180 },
        { to: [0, 0], ms: 180 },
        { to: [0, 0], ms: 600 },
      ]);
      expect(angleBetween(tracker.camera(head(0)), head(0)) / DEGREES).toBeLessThan(0.1);
    }
  });

  it.each([
    ["turning quickly", 400],
    ["the menu was open", 5000],
  ])("catches up after %s, without jumping", (_, start) => {
    const tracker = new HeadTracker();
    look(tracker, start === 400 ? [{ to: [90, 0], ms: 400 }] : [{ to: [0, 0], ms: 400 }]);
    let [last, biggest] = [facing(tracker.camera(head(90))).left, 0];
    for (let at = start + 16; at < start + 2100; at += 16) {
      tracker.dragScreen(head(90), EDGES, at);
      const { left } = facing(tracker.camera(head(90)));
      biggest = Math.max(biggest, Math.abs(left - last));
      last = left;
    }
    expect(last).toBeCloseTo(35, 0);
    expect(biggest).toBeLessThan(2);
  });
});
