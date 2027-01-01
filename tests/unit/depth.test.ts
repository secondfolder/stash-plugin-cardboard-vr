import { describe, expect, it } from "vitest";
import { degreesFor, distanceFor, focus, MenuDepth, REACH, RIGHT_WIDTH, type Sample, SIDE } from "../../src/depth.ts";

/** Rough enough for no two parts to be alike */
function texture(seed: number): (x: number, y: number) => number {
  const spots = Array.from({ length: 64 * 64 }, (_, i) => (Math.sin((i + seed) * 127.1) * 43758.5453) % 1);
  return (x, y) => {
    const spot = (column: number, row: number) => Math.abs(spots[((row + 64) % 64) * 64 + ((column + 64) % 64)] ?? 0);
    const [i, j] = [Math.floor(x / 5), Math.floor(y / 5)];
    const [a, b] = [x / 5 - i, y / 5 - j];
    const top = spot(i, j) * (1 - a) + spot(i + 1, j) * a;
    return 255 * (top * (1 - b) + (spot(i, j + 1) * (1 - a) + spot(i + 1, j + 1) * a) * b);
  };
}
function sample(width: number, shade: (x: number, y: number) => number): Sample {
  const pixels = Array.from({ length: width * SIDE }, (_, i) => shade(i % width, Math.floor(i / width)));
  return { pixels, width, height: SIDE };
}
/** What both eyes see, with each place's shade by where it is for the left one and which eye it is */
const seen = (shade: (x: number, y: number, eye: "left" | "right") => number) =>
  focus(
    sample(SIDE, (x, y) => shade(x, y, "left")),
    sample(RIGHT_WIDTH, (x, y) => shade(x - REACH, y, "right")),
  );
/** Something so many degrees apart, at four pixels to a degree */
const thing = (seed: number, degrees: number) => {
  const shade = texture(seed);
  return (x: number, y: number, eye: "left" | "right") => shade(x + 500 + (eye === "right" ? degrees * 4 : 0), y);
};

describe("working out how near a 3D video is", () => {
  it.each([0, 0.8, 5, 13.3, 30])("finds what's %f° apart", (degrees) => {
    expect(seen(thing(3, degrees))).toBeCloseTo(degrees, 1);
  });

  it("goes by what's in the middle, rather than what's nearer off to the side", () => {
    const [middle, side] = [thing(1, 2), thing(9, 12)];
    expect(seen((x, y, eye) => (y > 75 ? side : middle)(x, y, eye))).toBeCloseTo(2, 0);
    expect(seen((x, y, eye) => (y > 25 ? side : middle)(x, y, eye))).toBeCloseTo(12, 0);
  });

  it("doesn't guess when it's plain, repeats itself, or isn't the same thing", () => {
    expect(seen(() => 90)).toBeUndefined();
    expect(seen((x) => ((x + 800) % 8 < 4 ? 40 : 200))).toBeUndefined();
    const [one, other] = [thing(1, 0), thing(50, 0)];
    expect(seen((x, y, eye) => (eye === "left" ? one : other)(x, y, eye))).toBeUndefined();
  });

  it("turns how far apart the eyes' pictures are into metres, and back", () => {
    expect(distanceFor(2.444, 0.064)).toBeCloseTo(1.5, 2);
    expect(degreesFor(distanceFor(5, 0.064), 0.064)).toBeCloseTo(5);
    expect(distanceFor(0, 0.064)).toBe(Number.POSITIVE_INFINITY);
  });
});

describe("keeping the menu in front of what it's over", () => {
  const camera = [0, 0, 0, 1] as const;
  /** A video whose middle is as many degrees apart as it's set to */
  function watching(apart: number | undefined) {
    const video = { currentTime: 0 };
    const at = { apart, looks: 0, now: 0 };
    const depth = new MenuDepth(() => {
      at.looks++;
      return { apart: at.apart, ms: 5 };
    });
    const looking = { video: video as HTMLVideoElement, screening: "180 LR" as const, camera, eyesApart: 0.064 };
    depth.match(looking, 0);
    const play = (ms: number, playing = true) => {
      for (const end = at.now + ms; at.now < end; at.now += 20) {
        if (playing) video.currentTime += 0.02;
        depth.follow(looking, at.now);
      }
    };
    return { depth, at, play };
  }

  it("goes to where something nearer is as the video plays, and back", () => {
    const { depth, at, play } = watching(5);
    const before = depth.now;
    expect(before).toBeCloseTo(distanceFor(5.3, 0.064));
    at.apart = 18;
    play(900);
    // One odd measurement doesn't count
    expect(depth.now).toBe(before);
    play(4000);
    expect(depth.now).toBeCloseTo(distanceFor(18.3, 0.064));
    at.apart = 5;
    play(5000);
    expect(depth.now).toBeCloseTo(before);
  });

  it("stays put for small changes, and when there's no telling", () => {
    const { depth, at, play } = watching(5);
    const before = depth.now;
    at.apart = 5.4;
    play(3000);
    at.apart = undefined;
    play(3000);
    expect(depth.now).toBe(before);
  });

  it("doesn't look again while the video's paused", () => {
    const { at, play } = watching(5);
    play(3000, false);
    expect(at.looks).toBeLessThanOrEqual(2);
  });

  it("comes no nearer than 15 cm, by itself or by hand", () => {
    const { depth } = watching(35);
    expect(depth.now).toBe(0.15);
    depth.moveTo(0.05);
    expect(depth.now).toBe(0.15);
    depth.moveTo(0.3);
    expect(depth.now).toBeCloseTo(0.3);
  });
});
