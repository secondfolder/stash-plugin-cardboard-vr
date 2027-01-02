import { afterEach, describe, expect, it, vi } from "vitest";
import { PlayButtons, spreadFrom } from "../../src/play-buttons.ts";
import {
  aboutX,
  aboutY,
  angleApart,
  DEGREES,
  forward,
  levelOf,
  multiply,
  type Quaternion,
  type Vector,
} from "../../src/quaternion.ts";
import type { ThreeParts } from "../../src/three-parts.ts";
import type { Vr } from "../../src/vr-internals.ts";

describe("spreadFrom", () => {
  const head = (left: number, up: number) => multiply(aboutY(left * DEGREES), aboutX(up * DEGREES));
  const looks = [head(0, 0), head(70, -40), head(-160, 60), head(10, 90)];

  it("has one near wherever the viewer looks, and no two near each other", () => {
    for (const from of looks) {
      const places = spreadFrom(from).map(forward);
      for (const [i, place] of places.entries()) {
        for (const other of places.slice(i + 1)) expect(angleApart(place, other) / DEGREES).toBeGreaterThan(63);
      }
      for (let up = -90; up <= 90; up += 5) {
        for (let left = -180; left < 180; left += 5) {
          const at: Vector = forward(head(left, up));
          const nearest = Math.min(...places.map((place) => angleApart(place, at)));
          expect(nearest / DEGREES).toBeLessThan(38);
        }
      }
    }
  });

  it("leaves what's being looked at clear, with one just below it, and has them upright", () => {
    const places = spreadFrom(head(30, 10));
    const offs = places.map((place) => angleApart(forward(place), forward(head(30, 10))) / DEGREES);
    expect(Math.min(...offs)).toBeCloseTo(20);
    for (const place of places) expect(levelOf(place).lean).toBeCloseTo(0);
  });
});

describe("the buttons themselves", () => {
  type Mesh = Record<"position" | "quaternion" | "scale", { at: number[]; set: (...at: number[]) => void }>;
  const setUp = (distanceAt: (camera: Quaternion) => number) => {
    const context = new Proxy({}, { get: () => () => undefined, set: () => true });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as never);
    const meshes: (Mesh & { visible: boolean })[] = [];
    const part = () => ({
      at: [] as number[],
      set(...at: number[]) {
        this.at = at;
      },
    });
    const makeMesh = () => {
      const mesh = { position: part(), quaternion: part(), scale: part(), visible: false, material: { map: {} } };
      meshes.push(mesh);
      return mesh;
    };
    const buttons = new PlayButtons({ makeMesh } as unknown as ThreeParts, {} as Vr, 1);
    let now = 0;
    let time = 100;
    const look = (camera: Quaternion, ms = 16) => {
      for (const until = now + ms; now < until; ) {
        now += 16;
        buttons.frame({ paused: true, hidden: false, camera, time, seeking: false, distanceAt, now });
      }
    };
    const whereTheyAre = () =>
      JSON.stringify(meshes.map(({ position, quaternion, scale }) => [position.at, quaternion.at, scale.at]));
    const seek = () => time++;
    return { meshes, look, whereTheyAre, seek };
  };
  const head = (left: number, up: number) => multiply(aboutY(left * DEGREES), aboutX(up * DEGREES));
  afterEach(() => void vi.restoreAllMocks());

  it("go away while it's worked out how far away they are at another place in the video", () => {
    let away = 1;
    const { meshes, look, seek } = setUp(() => away);
    look(head(0, 0), 1500);
    away = 2;
    seek();
    look(head(0, 0), 300);
    expect(meshes.some(({ visible }) => visible)).toBe(false);
    look(head(0, 0), 700);
    expect(meshes.every(({ visible, scale }) => visible && scale.at[0] === 2)).toBe(true);
  });

  it("stay exactly where they are as the viewer looks around, each as near as what it's over", () => {
    const { meshes, look, whereTheyAre } = setUp((camera) => 1 + Math.abs(forward(camera)[0]));
    look(head(0, 0), 1500);
    expect(meshes.every(({ visible }) => visible)).toBe(true);
    const before = whereTheyAre();
    for (let i = 0; i < 360; i++) {
      look(head(i, 60 * Math.sin(i / 20)));
      expect(whereTheyAre(), `at ${i}°`).toBe(before);
    }
    for (const { position } of meshes) {
      const [x = 0, y = 0, z = 0] = position.at;
      const away = Math.hypot(x, y, z);
      expect(away).toBeCloseTo(1 + Math.abs(x / away));
    }
  });
});
