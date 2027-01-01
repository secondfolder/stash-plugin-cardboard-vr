import { BOTH_SIDES } from "./three-parts.ts";
import { DEGREES } from "./quaternion.ts";
import type { Vr } from "./vr-internals.ts";

/** How far away it is, in metres. Close enough to feel like a room, and far enough for easy looking */
const DISTANCE = 8;
/** How much of the view it takes up at most, at its normal size, in degrees */
const WIDEST = 80;
const TALLEST = 50;

export const SMALLEST_SIZE = 0.5;
export const BIGGEST_SIZE = 1.8;

/** The angle a screen goes around the viewer, and half its height, for a video that's so many times as wide as high */
export function screenShape(aspect: number, size: number): { angle: number; halfHeight: number } {
  const tallest = DISTANCE * Math.tan((TALLEST / 2) * DEGREES);
  const halfHeight = Math.min(tallest, (WIDEST * DEGREES * DISTANCE) / aspect / 2) * size;
  return { angle: (2 * halfHeight * aspect) / DISTANCE, halfHeight };
}

/** How far its edges are from its middle, in degrees, as the viewer sees it */
export function screenEdges(aspect: number, size: number): { side: number; top: number } {
  const { angle, halfHeight } = screenShape(aspect, size);
  return { side: angle / 2 / DEGREES, top: Math.atan(halfHeight / DISTANCE) / DEGREES };
}

/**
 * Bends the sphere that the VR library shows 360° video on into a screen that curves around the viewer.
 *
 * The sphere is a grid of points. Its first and last rows only have half their triangles, as they meet at a point, so
 * those rows are squashed flat.
 */
export function makeBigScreen({ movieScreen: screen }: Vr, aspect: number, size: number): boolean {
  if (!screen) return false;
  const { position, uv } = screen.geometry.attributes;
  const across = Math.round(Math.sqrt(position.count));
  if (across * across !== position.count || uv.count !== position.count) return false;
  const { angle, halfHeight } = screenShape(aspect || 16 / 9, size);
  for (let i = 0; i < position.count; i++) {
    const u = (i % across) / (across - 1);
    const v = Math.max(0, Math.min(1, (Math.floor(i / across) - 1) / (across - 3)));
    const turn = (u - 0.5) * angle;
    position.array.set([DISTANCE * Math.sin(turn), halfHeight * (1 - 2 * v), -DISTANCE * Math.cos(turn)], i * 3);
    uv.array.set([u, 1 - v], i * 2);
  }
  position.needsUpdate = true;
  uv.needsUpdate = true;
  screen.geometry.boundingSphere = null;
  screen.scale.set(1, 1, 1);
  screen.quaternion.set(0, 0, 0, 1);
  screen.material.side = BOTH_SIDES;
  screen.material.needsUpdate = true;
  screen.frustumCulled = false;
  return true;
}
