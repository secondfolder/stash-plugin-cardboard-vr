import { describe, expect, it } from "vitest";
import { HeadTracker } from "../../src/head-tracking.ts";
import {
  aboutX,
  aboutY,
  aboutZ,
  angleApart,
  angleBetween,
  DEGREES,
  forward,
  levelOf,
  multiply,
} from "../../src/quaternion.ts";

/** What an iPhone 15 Pro shows of the video in a standard Cardboard */
const REACH = { up: 52 };

/** A head turned left and tilted up, in degrees */
const head = (left: number, up = 0, lean = 0) =>
  multiply(multiply(aboutY(left * DEGREES), aboutX(up * DEGREES)), aboutZ(lean * DEGREES));

const facing = (camera: ReturnType<typeof head>) => {
  const [x, y, z] = forward(camera);
  return { left: Math.atan2(-x, -z) / DEGREES, up: Math.asin(y) / DEGREES };
};

/** Moves smoothly, as the phone reports it, and returns where the camera ends up facing */
function sweep(
  tracker: HeadTracker,
  from: [number, number],
  to: [number, number],
  reach: (typeof REACH & { edge?: number }) | undefined,
) {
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

  it("keeps the old heading when recentred while looking straight up", () => {
    const tracker = new HeadTracker();
    tracker.recentre(head(40));
    tracker.recentre(head(200, 89));
    expect(facing(tracker.camera(head(40))).left).toBeCloseTo(0);
  });
});

describe("dragging a 180° video by its edge", () => {
  it("has its edge further out when it's zoomed in, and nearer when it's zoomed out", () => {
    for (const edge of [70, 113]) {
      const reach = { ...REACH, edge };
      expect(sweep(new HeadTracker(), [0, 0], [150, 0], reach).left).toBeCloseTo(edge);
      expect(sweep(new HeadTracker(), [0, 0], [0, 80], reach).up).toBeCloseTo(edge - REACH.up);
    }
  });

  it("stops at the edge sideways, and gives way at once when turning back", () => {
    const tracker = new HeadTracker();
    expect(sweep(tracker, [0, 0], [150, 0], REACH).left).toBeCloseTo(90);
    expect(sweep(tracker, [150, 0], [60, 0], REACH).left).toBeCloseTo(0);
  });

  it("starts as the edge comes into view when looking up", () => {
    expect(sweep(new HeadTracker(), [0, 0], [0, 70], REACH).up).toBeCloseTo(90 - REACH.up);
  });

  it("lets the viewer look all the way down to the edge first", () => {
    expect(sweep(new HeadTracker(), [0, 0], [0, -85], REACH).up).toBeCloseTo(-85);
    expect(sweep(new HeadTracker(), [0, 0], [0, -85], { ...REACH, edge: 70 }).up).toBeCloseTo(-70);
    // Having been dragged up, its edge isn't as far down, and comes back with the head from there
    const tracker = new HeadTracker();
    sweep(tracker, [0, 0], [0, 78], REACH);
    expect(sweep(tracker, [0, 78], [0, -40], REACH).up).toBeCloseTo(-80);
    sweep(tracker, [0, -40], [0, -70], REACH);
    expect(facing(tracker.camera(head(0), undefined)).up).toBeCloseTo(-20);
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

/** Keeps the head there for a while. @returns The time afterwards */
function stay(tracker: HeadTracker, at: ReturnType<typeof head>, ms: number, from = 0, drifts = false) {
  for (let now = from; now <= from + ms; now += 16) tracker.frame(at, now, false, drifts);
  return from + ms;
}
const leanOf = (camera: ReturnType<typeof head>) => levelOf(camera).lean / DEGREES;

describe("recentring on part of the video", () => {
  /** Points at something, and then shows which way's ahead. @returns What's then seen there */
  const recentre = (tracker: HeadTracker, at: ReturnType<typeof head>, ahead: ReturnType<typeof head>) => {
    const pointedAt = facing(tracker.camera(at));
    tracker.hold(at);
    tracker.letGo(ahead);
    stay(tracker, ahead, 400);
    return { pointedAt, camera: tracker.camera(ahead) };
  };

  it("puts what was pointed at in front, the right way up, however far back the head is", () => {
    for (const up of [0, 45, 60, 80, 92, 100, 120]) {
      for (const at of [head(0), head(40), head(-50, 25), head(10, -30)]) {
        const tracker = new HeadTracker();
        const { pointedAt, camera } = recentre(tracker, at, head(70, up));
        expect(facing(camera).left).toBeCloseTo(pointedAt.left);
        expect(facing(camera).up).toBeCloseTo(pointedAt.up);
        expect(leanOf(camera)).toBeCloseTo(0);
      }
    }
  });

  it("does on the viewer's side too, and ignores a small lean", () => {
    const tracker = new HeadTracker();
    const { camera } = recentre(tracker, head(40), head(0, 0, 90));
    expect(facing(camera).left).toBeCloseTo(40);
    expect(leanOf(camera)).toBeCloseTo(0);
    expect(leanOf(recentre(new HeadTracker(), head(40), head(0, 0, 12)).camera)).toBeCloseTo(12);
  });

  it("has what was pointed at go along with the head until then", () => {
    const tracker = new HeadTracker();
    tracker.hold(head(40, 20));
    for (const at of [head(40, 20), head(0), head(-120, 70, 30)]) {
      expect(angleBetween(tracker.camera(at), head(40, 20))).toBeCloseTo(0);
    }
  });

  it("goes smoothly from where it was held, and back if that's cancelled", () => {
    const tracker = new HeadTracker();
    tracker.hold(head(30));
    tracker.cancelHold();
    expect(facing(tracker.camera(head(0))).left).toBeCloseTo(30);
    let before = 30;
    for (let now = 0; now <= 320; now += 16) {
      tracker.frame(head(0), now, false, false);
      const { left } = facing(tracker.camera(head(0)));
      expect(before - left).toBeGreaterThanOrEqual(-1e-6);
      expect(before - left).toBeLessThan(4);
      before = left;
    }
    expect(before).toBeCloseTo(0);
  });

  it("can still be dragged by its edges, overhead or on its side", () => {
    for (const ahead of [head(0, 90), head(0, 0, 90)]) {
      const tracker = new HeadTracker();
      recentre(tracker, head(0), ahead);
      const turned = (left: number, up = 0) => multiply(ahead, head(left, up));
      for (let left = 0; left <= 130; left++) tracker.camera(turned(left), REACH);
      expect(facing(tracker.camera(turned(130), REACH)).left).toBeCloseTo(90);
      const other = new HeadTracker();
      recentre(other, head(0), ahead);
      for (let up = 0; up <= 60; up++) other.camera(turned(0, up), REACH);
      expect(facing(other.camera(turned(0, 60), REACH)).up).toBeCloseTo(90 - REACH.up);
    }
  });

  it("starts the next video with its own centre there", () => {
    const tracker = new HeadTracker();
    recentre(tracker, head(40, 20), head(0, 80));
    tracker.startAfresh();
    expect(angleBetween(tracker.camera(head(0, 80)), head(0))).toBeCloseTo(0);
  });
});

describe("lying on one side", () => {
  it("turns the video to match, and back when sitting up again", () => {
    for (const side of [90, -90, 60, -75]) {
      const tracker = new HeadTracker();
      tracker.recentre(head(20));
      const now = stay(tracker, head(30, 10, side), 1300);
      const lying = tracker.camera(head(30, 10, side));
      expect(facing(lying).left).toBeCloseTo(10);
      expect(facing(lying).up).toBeCloseTo(10);
      expect(leanOf(lying)).toBeCloseTo(0);
      // A little off level, as heads are. What was looked at stays put, so it ends up slightly higher or lower
      stay(tracker, head(25, 0, 6), 1300, now);
      expect(Math.abs(leanOf(tracker.camera(head(25, 0, 0))))).toBeLessThan(1.5);
    }
  });

  it("waits until the head's stopped, however slowly it goes", () => {
    for (const ms of [500, 1500, 4000]) {
      const tracker = new HeadTracker();
      for (let now = 0; now <= ms; now += 16) tracker.frame(head(0, 0, (90 * now) / ms), now, false, false);
      stay(tracker, head(0, 0, 90), 1300, ms);
      expect(Math.abs(leanOf(tracker.camera(head(0, 0, 90))))).toBeLessThan(5);
    }
  });

  it("isn't taken from a small lean, a short one, or while the menu's open", () => {
    const tracker = new HeadTracker();
    stay(tracker, head(0, 0, 30), 3000);
    stay(tracker, head(0, 0, 90), 400, 3000);
    for (let now = 3400; now < 6000; now += 16) tracker.frame(head(0, 0, 90), now, true, false);
    expect(leanOf(tracker.camera(head(0)))).toBeCloseTo(0);
  });

  it("isn't taken from looking aside while leaning back", () => {
    for (const back of [0, 30, 45, 60]) {
      for (let aside = -60; aside <= 60; aside += 5) {
        const tracker = new HeadTracker();
        // Turning about the neck, which leans back with the head
        const at = multiply(aboutX(back * DEGREES), aboutY(aside * DEGREES));
        const before = tracker.camera(at);
        stay(tracker, at, 2000);
        expect(angleBetween(tracker.camera(at), before), `${back}° back, ${aside}° aside`).toBeCloseTo(0);
      }
    }
  });
});

describe("bringing what's watched round to the front", () => {
  /** Keeps looking at the same spot in the video, wherever that goes */
  const watch = (tracker: HeadTracker, left: number, up: number, ms: number, from: number) => {
    const base = levelOf(tracker.base);
    let at = [left, up] as const;
    for (let now = from; now <= from + ms; now += 16) {
      const aim = multiply(base.level, head(...at));
      tracker.frame(aim, now, false, true);
      const seen = facing(tracker.camera(aim));
      const error = { left: spot.left - seen.left, up: spot.up - seen.up };
      at = [at[0] + error.left, at[1] + error.up];
    }
    return at;
  };
  let spot = { left: 0, up: 0 };

  it("does slowly, and leaves the video level after going back and forth", () => {
    const tracker = new HeadTracker();
    let now = 0;
    for (const to of [
      { left: 40, up: 25 },
      { left: -30, up: -20 },
      { left: 35, up: -25 },
      { left: 0, up: 0 },
    ]) {
      // Where the head has to be to see it
      let best = { left: 0, up: 0, off: Infinity };
      for (let left = -90; left <= 90; left++) {
        for (let up = -60; up <= 60; up++) {
          const seen = facing(tracker.camera(head(left, up)));
          const off = Math.hypot(seen.left - to.left, seen.up - to.up);
          if (off < best.off) best = { left, up, off };
        }
      }
      spot = facing(tracker.camera(head(best.left, best.up)));
      const before = tracker.camera(head(0));
      watch(tracker, best.left, best.up, 3900, now);
      expect(angleBetween(tracker.camera(head(0)), before)).toBeCloseTo(0);
      watch(tracker, best.left, best.up, 5000, now + 3916);
      expect(angleBetween(tracker.camera(head(0)), before) / DEGREES).toBeLessThan(17.6);
      watch(tracker, best.left, best.up, 0, now + 8932);
      now += 8932;
      const seen = watch(tracker, best.left, best.up, 60_000, now);
      now += 60_016;
      expect(Math.hypot(...seen)).toBeLessThan(0.5);
      expect(Math.abs(leanOf(tracker.camera(head(0))))).toBeLessThan(0.3);
    }
  });

  it("says what's drifting and where to, and stops once it isn't followed", () => {
    const tracker = new HeadTracker();
    spot = { left: 40, up: 0 };
    watch(tracker, 40, 0, 3900, 0);
    expect(tracker.drifting).toBeUndefined();
    watch(tracker, 40, 0, 3000, 3916);
    const { at, to } = tracker.drifting ?? {};
    expect(angleApart(at ?? [0, 0, 0], forward(head(40)))).toBeCloseTo(0);
    // It's on its way there
    expect(angleApart(to ?? [0, 0, 0], forward(head(0))) / DEGREES).toBeGreaterThan(4);

    const still = new HeadTracker();
    let now = stay(still, head(40), 6000, 0, true);
    // The eyes go first
    expect(still.drifting?.followed).toBe(true);
    now = stay(still, head(40), 800, now, true);
    expect(still.drifting?.followed).toBe(false);
    now = stay(still, head(40), 1700, now, true);
    expect(still.drifting).toBeUndefined();
  });

  it("slows down when it isn't looked at, and goes on if it is again in time", () => {
    const tracker = new HeadTracker();
    spot = { left: 40, up: 0 };
    watch(tracker, 40, 0, 6500, 0);
    const moved = (from: number, ms: number, at: ReturnType<typeof head>) => {
      const before = tracker.camera(head(0));
      stay(tracker, at, ms, from, true);
      return angleBetween(before, tracker.camera(head(0))) / DEGREES;
    };
    const [first, second] = [moved(6516, 500, head(0, 40)), moved(7016, 500, head(0, 40))];
    expect(second).toBeLessThan(first);
    expect(tracker.drifting?.followed).toBe(false);
    watch(tracker, spot.left - facing(tracker.camera(head(0))).left, 0, 300, 7532);
    expect(tracker.drifting?.followed).toBe(true);
  });

  it("doesn't unless it's turned on, or while looking about", () => {
    const tracker = new HeadTracker();
    let now = stay(tracker, head(40), 20_000);
    for (let i = 0; i < 20; i++) now = stay(tracker, head(i % 2 ? 40 : 30), 1000, now, true);
    now = stay(tracker, head(8), 10_000, now, true);
    expect(angleBetween(tracker.camera(head(0)), head(0))).toBeCloseTo(0);
  });
});
