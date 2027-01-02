import { BOTH_SIDES } from "./three-parts.ts";
import { DEGREES } from "./quaternion.ts";
import type { Mesh, Vr } from "./vr-internals.ts";
import { zoomed, zoomedAngle } from "./zoom.ts";
import { degreesOf, eyesOf, type Layout, partsOf, type Screening } from "./vr-kind.ts";

/** How far away it is, in metres. Close enough to feel like a room, and far enough for easy looking */
const DISTANCE = 8;
/** How much of the view it takes up at most, at its normal size, in degrees */
const WIDEST = 80;
const TALLEST = 50;

export const SMALLEST_SIZE = 0.5;
export const BIGGEST_SIZE = 1.8;

/** The angle a screen goes around the viewer, and half its height, for a video that's so many times as wide as high */
function screenShape(aspect: number, size: number): { angle: number; halfHeight: number } {
  const tallest = DISTANCE * Math.tan((TALLEST / 2) * DEGREES);
  const halfHeight = Math.min(tallest, (WIDEST * DEGREES * DISTANCE) / aspect / 2) * size;
  return { angle: (2 * halfHeight * aspect) / DISTANCE, halfHeight };
}

/** How far its edges are from its middle, in degrees, as the viewer sees it */
function screenEdges(aspect: number, size: number): { side: number; top: number } {
  const { angle, halfHeight } = screenShape(aspect, size);
  return { side: angle / 2 / DEGREES, top: Math.atan(halfHeight / DISTANCE) / DEGREES };
}

/** Any wider than this, and its top and bottom have been cut off, rather than it having been squeezed */
const SQUARE = 1.2;
/** For those that are all around the viewer, so it doesn't show. Beyond anything that's put in front of them */
const FAR = 100;

type Point = readonly [x: number, y: number, z: number];
type Form = {
  /** Where a point of one eye's picture goes, in metres. Across and up go from -0.5 to 0.5 */
  place(across: number, up: number): Point;
  /** Which point of the picture is in some direction, which can be outside it */
  find(direction: Point): [across: number, up: number];
};

/** A ball with the viewer inside, or so many degrees of one */
function ball(wide: number, high: number): Form {
  return {
    place(across, up) {
      const [turn, pitch] = [across * wide * DEGREES, up * high * DEGREES];
      const level = FAR * Math.cos(pitch);
      return [level * Math.sin(turn), FAR * Math.sin(pitch), -level * Math.cos(turn)];
    },
    find([x, y, z]) {
      return [Math.atan2(x, -z) / DEGREES / wide, Math.atan2(y, Math.hypot(x, z)) / DEGREES / high];
    },
  };
}

/** Where how far something is from the middle of the picture is how far it is from straight ahead, up to half of `wide` */
function fisheye(wide: number, aspect: number): Form {
  return {
    place(across, up) {
      const y = up / aspect;
      const out = Math.hypot(across, y);
      const angle = Math.min(Math.PI, out * wide * DEGREES);
      const aside = out ? (FAR * Math.sin(angle)) / out : 0;
      return [across * aside, y * aside, -FAR * Math.cos(angle)];
    },
    find([x, y, z]) {
      const aside = Math.hypot(x, y);
      const out = aside ? Math.atan2(aside, -z) / DEGREES / wide / aside : 0;
      return [x * out, y * out * aspect];
    },
  };
}

/** A screen that curves around the viewer */
function bigScreen(aspect: number, size: number): Form {
  const { angle, halfHeight } = screenShape(aspect, size);
  return {
    place(across, up) {
      const turn = across * angle;
      return [DISTANCE * Math.sin(turn), 2 * halfHeight * up, -DISTANCE * Math.cos(turn)];
    },
    find([x, y, z]) {
      return [Math.atan2(x, -z) / angle, ((y / Math.hypot(x, z)) * DISTANCE) / (2 * halfHeight)];
    },
  };
}

/** How wide one eye's picture is meant to be for its height, as 3D films are often squeezed to fit both in */
function screenAspect(aspect: number, layout: Layout): number {
  if (layout === "LR" && aspect > 2.4) return aspect / 2;
  return layout === "TB" && aspect < SQUARE ? aspect * 2 : aspect;
}

/**
 * How many degrees high it is, for one that's so many wide but not all the way round. With both eyes' pictures in it, the
 * whole of each is there, however squeezed
 */
const highOf = (wide: number, aspect: number, layout: Layout): number =>
  layout === "Mono" && aspect > SQUARE ? wide / aspect : wide;

/**
 * @param aspect How many times as wide as high the whole video is
 * @param size How many times its normal size a big screen is, or how far anything else is zoomed in
 */
export function formOf(screening: Screening, aspect: number, size = 1): Form {
  const { shape, layout } = partsOf(screening);
  const wide = degreesOf(shape);
  if (!wide) return bigScreen(screenAspect(aspect, layout), size);
  if (shape.startsWith("Fisheye")) return zoomedForm(fisheye(wide, layout === "Mono" ? aspect : 1), size);
  return zoomedForm(shape === "360" ? ball(360, 180) : ball(wide, highOf(wide, aspect, layout)), size);
}

const AHEAD = [0, 0, -1] as const;
function zoomedForm(form: Form, zoom: number): Form {
  if (zoom === 1) return form;
  return {
    place: (across, up) => zoomed(form.place(across, up), AHEAD, zoom).point,
    find: (direction) => form.find(zoomed(direction, AHEAD, 1 / zoom).point),
  };
}

/** How far the edges are from the middle, in degrees */
export function edgesOf(screening: Screening, aspect: number, size: number): { side: number; top: number } {
  const { shape, layout } = partsOf(screening);
  const wide = degreesOf(shape);
  if (!wide) return screenEdges(screenAspect(aspect, layout), size);
  // Nothing's further up than straight up
  const top = shape === "360" ? 90 : highOf(wide, aspect, layout) / 2;
  return { side: zoomedAngle(wide / 2, size), top: Math.min(90, zoomedAngle(top, size)) };
}

/** What the right eye sees, for each that the left eye has been given */
const rightScreens = new WeakMap<Mesh, Mesh>();

/** three.js's layers that only one of the eyes sees */
const LEFT_ONLY = 1;
const RIGHT_ONLY = 2;

/**
 * Bends the sphere that the VR library shows 360° video on into another shape, with another one for the right eye if it
 * has a picture of its own.
 *
 * The sphere is a grid of points. Its first and last rows only have half their triangles, as they meet at a point, so
 * those rows are squashed flat.
 *
 * @returns False if the library's changed too much
 */
export function makeShape(vr: Vr, screening: Screening, aspect: number, size: number): boolean {
  const { movieScreen: left } = vr;
  if (!left) return false;
  const { position, uv } = left.geometry.attributes;
  const across = Math.round(Math.sqrt(position.count));
  if (across * across !== position.count || uv.count !== position.count) return false;
  const form = formOf(screening, aspect, size);
  const { layout } = partsOf(screening);
  const { part, right } = eyesOf(layout);

  const bend = (mesh: Mesh, from: { x: number; y: number }) => {
    const { geometry, material } = mesh;
    const points = geometry.attributes;
    for (let i = 0; i < points.position.count; i++) {
      const u = (i % across) / (across - 1);
      const v = Math.max(0, Math.min(1, (Math.floor(i / across) - 1) / (across - 3)));
      points.position.array.set(form.place(u - 0.5, 0.5 - v), i * 3);
      // Textures go up from the bottom
      points.uv.array.set([from.x + u * part.x, 1 - from.y - v * part.y], i * 2);
    }
    points.position.needsUpdate = true;
    points.uv.needsUpdate = true;
    geometry.boundingSphere = null;
    mesh.scale.set(1, 1, 1);
    mesh.quaternion.set(0, 0, 0, 1);
    material.side = BOTH_SIDES;
    material.needsUpdate = true;
    mesh.frustumCulled = false;
  };
  bend(left, { x: 0, y: 0 });
  if (layout === "Mono") return true;

  let other = rightScreens.get(left);
  if (!other) {
    other = new left.constructor(left.geometry.clone(), left.material);
    rightScreens.set(left, other);
    left.layers.set(LEFT_ONLY);
    other.layers.set(RIGHT_ONLY);
    // Outside Cardboard mode there's one camera, which would see neither
    vr.camera?.layers.enable(LEFT_ONLY);
    vr.scene?.add(other);
  }
  bend(other, right);
  return true;
}
