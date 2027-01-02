import { DEGREES, forward, inverse, type Vector } from "./quaternion.ts";
import type { Geometry, Vr } from "./vr-internals.ts";
import { partsOf, type Screening } from "./vr-kind.ts";

/** Each step is so many times the last */
const STEP = 1.1;
const SMALLEST = 0.7;
const BIGGEST = 2;
/** Any further, and the two eyes' pictures of what's off to one side stop lining up */
const BIGGEST_3D = 1.5;

export type ZoomRange = { least: number; most: number };

/** How far VR videos can be zoomed. A big screen has its own sizes */
export const zoomRange = (screening: Screening | undefined): ZoomRange => ({
  least: SMALLEST,
  most: screening && partsOf(screening).layout !== "Mono" ? BIGGEST_3D : BIGGEST,
});

/** The next step in or out. Always stops at normal on the way past */
export function zoomStep(now: number, by: 1 | -1 | "normal", { least, most }: ZoomRange): number {
  if (by === "normal") return 1;
  const next = now * STEP ** by;
  const isPast = (now - 1) * (next - 1) < 0 || Math.abs(next - 1) < 0.02;
  return isPast && now !== 1 ? 1 : Math.max(least, Math.min(most, next));
}

/**
 * Where something goes when the video's zoomed, by how far it is from `ahead`: `tan(new / 2) = zoom * tan(old / 2)`. That
 * keeps the shapes of small things, and works all the way round, as nothing gets past straight behind.
 *
 * It's the video's shape that changes. Narrowing the camera's view instead would make everything swim as the head turns.
 *
 * @returns How many times as big things are there, too
 */
export function zoomed([x, y, z]: Vector, ahead: Vector, zoom: number): { point: Vector; scale: number } {
  const size = Math.hypot(x, y, z);
  const along = x * ahead[0] + y * ahead[1] + z * ahead[2];
  const cos = size ? along / size : 1;
  const below = 1 + cos + zoom * zoom * (1 - cos);
  const scale = (2 * zoom) / below;
  const newAlong = (size * (1 + cos - zoom * zoom * (1 - cos))) / below;
  const to = (value: number, axis: number) => newAlong * axis + scale * (value - along * axis);
  return { point: [to(x, ahead[0]), to(y, ahead[1]), to(z, ahead[2])], scale };
}

/** How far from the middle something that was so many degrees from it is */
export const zoomedAngle = (degrees: number, zoom: number): number =>
  (2 * Math.atan(zoom * Math.tan((degrees * DEGREES) / 2))) / DEGREES;

/** Where the library put each of its shapes' points */
const originals = new WeakMap<Geometry, Float32Array>();

/** Zooms the video on the library's own shapes. Ours are made zoomed: see `makeShape` */
export function zoomLibraryShape(vr: Vr, zoom: number): void {
  vr.scene?.traverse((object) => {
    const { material, geometry, quaternion, scale } = object;
    const map = material?.map;
    // Everything else that's there has a picture of its own
    if (!geometry || !quaternion || !scale || !map) return;
    if (map !== vr.videoTexture && map !== vr.posterTexture) return;
    const { position } = geometry.attributes;
    if (!originals.has(geometry)) {
      if (zoom === 1) return;
      originals.set(geometry, position.array.slice());
    }
    const from = originals.get(geometry) ?? position.array;
    // The library turns some of them around, and makes them mirror images
    const [x, y, z] = forward(inverse([quaternion.x, quaternion.y, quaternion.z, quaternion.w]));
    const ahead: Vector = [x * Math.sign(scale.x), y * Math.sign(scale.y), z * Math.sign(scale.z)];
    for (let i = 0; i < from.length; i += 3) {
      position.array.set(zoomed([from[i] ?? 0, from[i + 1] ?? 0, from[i + 2] ?? 0], ahead, zoom).point, i);
    }
    position.needsUpdate = true;
    geometry.boundingSphere = null;
  });
}
