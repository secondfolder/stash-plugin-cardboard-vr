import { describe, expect, it } from "vitest";
import { angleApart, DEGREES, type Vector } from "../../src/quaternion.ts";
import { formOf } from "../../src/shapes.ts";
import type { Vr } from "../../src/vr-internals.ts";
import { zoomed, zoomedAngle, zoomLibraryShape, zoomRange, zoomStep } from "../../src/zoom.ts";

const AHEAD: Vector = [0, 0, -1];
/** So far from straight ahead, going so far round from the right */
const at = (off: number, round: number): Vector => [
  Math.sin(off * DEGREES) * Math.cos(round * DEGREES),
  Math.sin(off * DEGREES) * Math.sin(round * DEGREES),
  -Math.cos(off * DEGREES),
];

describe("zooming", () => {
  it("moves things away from the middle, and never past straight behind", () => {
    for (const zoom of [0.7, 1, 1.5, 2]) {
      for (const off of [0, 10, 60, 90, 130, 179, 180]) {
        const { point } = zoomed(at(off, 30), AHEAD, zoom);
        // As far round from the right as it was
        const wanted = at(off === 180 ? 180 : zoomedAngle(off, zoom), 30);
        expect(angleApart(point, wanted)).toBeCloseTo(0);
        expect(Math.hypot(...point)).toBeCloseTo(1);
      }
    }
    expect(zoomedAngle(90, 1.5)).toBeCloseTo(112.6, 1);
  });

  it("keeps the shapes of small things, and says how big they get", () => {
    for (const off of [0, 40, 100]) {
      const from = at(off, 20);
      const { point, scale } = zoomed(from, AHEAD, 1.5);
      for (const other of [at(off + 0.01, 20), at(off, 20.01)]) {
        const before = angleApart(from, other);
        if (before < 1e-9) continue;
        expect(angleApart(point, zoomed(other, AHEAD, 1.5).point) / before).toBeCloseTo(scale, 2);
      }
    }
  });

  it("goes in steps, stopping at normal on the way past", () => {
    const range = zoomRange("180 Mono");
    let zoom = 1;
    for (let i = 0; i < 10; i++) zoom = zoomStep(zoom, 1, range);
    expect(zoom).toBe(2);
    const seen = new Set<number>();
    for (let i = 0; i < 20; i++) {
      zoom = zoomStep(zoom, -1, range);
      seen.add(zoom);
    }
    expect(zoom).toBe(0.7);
    expect(seen).toContain(1);
    expect(zoomStep(0.7, "normal", range)).toBe(1);
    expect(zoomStep(1.45, 1, zoomRange("360 TB"))).toBe(1.5);
  });

  it("zooms the library's shapes just as it does ours, whichever way they've been turned", () => {
    // 360° ones are mirrored and given a quarter turn, as the library does
    const turned = { quaternion: { x: 0, y: -Math.SQRT1_2, z: 0, w: Math.SQRT1_2 }, scale: { x: -1, y: 1, z: 1 } };
    const straight = { quaternion: { x: 0, y: 0, z: 0, w: 1 }, scale: { x: 1, y: 1, z: 1 } };
    const toWorld = ([x, y, z]: Vector): Vector => [-z, y, -x];
    const places = [
      [0, 0],
      [0.1, 0.2],
      [-0.2, 0.1],
      [0.4, -0.3],
    ] as const;
    for (const { placed, out } of [
      { placed: turned, out: toWorld },
      { placed: straight, out: (point: Vector) => point },
    ]) {
      const video = {};
      // Its own way round undoes that
      const array = new Float32Array(
        places.flatMap(([across, up]) => [...out(formOf("360 Mono", 2).place(across, up))]),
      );
      const position = { array, needsUpdate: false };
      const other = { array: new Float32Array([0, 1, -1]) };
      const scene = {
        traverse: (visit: (object: object) => void) => {
          visit({});
          visit({ ...placed, material: { map: {} }, geometry: { attributes: { position: other } } });
          visit({ ...placed, material: { map: video }, geometry });
        },
      };
      const geometry = { attributes: { position }, boundingSphere: {} };
      const vr = { scene, videoTexture: video } as unknown as Vr;
      for (const zoom of [1, 1.5, 0.8, 1]) {
        zoomLibraryShape(vr, zoom);
        places.forEach(([across, up], i) => {
          const point = [...position.array.slice(i * 3, i * 3 + 3)] as unknown as Vector;
          const wanted = formOf("360 Mono", 2, zoom).place(across, up);
          expect(angleApart(out(point), wanted) / DEGREES).toBeLessThan(0.01);
        });
      }
      expect([...other.array]).toEqual([0, 1, -1]);
    }
  });
});
