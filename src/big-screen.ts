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

/** Where a point of the picture goes, in metres. Across it goes from -0.5 to 0.5, and up from the middle of its height */
type Place = (across: number, up: number) => [x: number, y: number, z: number];

/**
 * Bends the sphere that the VR library shows 360° video on into another shape.
 *
 * The sphere is a grid of points. Its first and last rows only have half their triangles, as they meet at a point, so
 * those rows are squashed flat.
 */
function reshape({ movieScreen: screen }: Vr, place: Place): boolean {
  if (!screen) return false;
  const { position, uv } = screen.geometry.attributes;
  const across = Math.round(Math.sqrt(position.count));
  if (across * across !== position.count || uv.count !== position.count) return false;
  for (let i = 0; i < position.count; i++) {
    const u = (i % across) / (across - 1);
    const v = Math.max(0, Math.min(1, (Math.floor(i / across) - 1) / (across - 3)));
    position.array.set(place(u - 0.5, 0.5 - v), i * 3);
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

/** A screen that curves around the viewer */
export function makeBigScreen(vr: Vr, aspect: number, size: number): boolean {
  const { angle, halfHeight } = screenShape(aspect, size);
  return reshape(vr, (across, up) => {
    const turn = across * angle;
    return [DISTANCE * Math.sin(turn), 2 * halfHeight * up, -DISTANCE * Math.cos(turn)];
  });
}

/** How far around the viewer one picture goes. Fisheye lenses for VR see a little behind themselves */
const HALF_WIDE = 180;
const FISHEYE_WIDE = 190;
/** The same for both eyes, so how far away doesn't show. Beyond anything that's put in front of it */
const HALF_DISTANCE = 100;
/** Any wider than this, and its top and bottom have been cut off, rather than it having been squeezed */
const SQUARE = 1.2;

/** How many degrees high one that's half a sphere is */
const halfHigh = (aspect: number): number => (aspect > SQUARE ? HALF_WIDE / aspect : HALF_WIDE);

/** Half a sphere around the viewer, or a band of one if the picture's wider than it's high */
export function makeHalf(vr: Vr, aspect: number): boolean {
  const high = halfHigh(aspect);
  return reshape(vr, (across, up) => {
    const [turn, pitch] = [across * HALF_WIDE * DEGREES, up * high * DEGREES];
    const level = HALF_DISTANCE * Math.cos(pitch);
    return [level * Math.sin(turn), HALF_DISTANCE * Math.sin(pitch), -level * Math.cos(turn)];
  });
}

/** The same through a fisheye lens, where how far something is from the middle is how far it is from straight ahead */
export function makeFisheye(vr: Vr, aspect: number): boolean {
  return reshape(vr, (across, up) => {
    const [x, y] = [across, up / aspect];
    const out = Math.hypot(x, y);
    const angle = Math.min(Math.PI, out * FISHEYE_WIDE * DEGREES);
    const aside = out ? (HALF_DISTANCE * Math.sin(angle)) / out : 0;
    return [x * aside, y * aside, -HALF_DISTANCE * Math.cos(angle)];
  });
}

/** How far those edges are from the middle, in degrees */
export const halfEdges = (aspect: number): { side: number; top: number } => ({
  side: HALF_WIDE / 2,
  top: halfHigh(aspect) / 2,
});
