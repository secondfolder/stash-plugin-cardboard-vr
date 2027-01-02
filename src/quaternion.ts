/** Rotations as [x, y, z, w], and only the sums head tracking needs. x points right, y up and z backwards */
export type Quaternion = readonly [number, number, number, number];
export type Vector = readonly [number, number, number];

export const DEGREES = Math.PI / 180;

export function multiply(a: Quaternion, b: Quaternion): Quaternion {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}

export const aboutX = (angle: number): Quaternion => [Math.sin(angle / 2), 0, 0, Math.cos(angle / 2)];
export const aboutY = (angle: number): Quaternion => [0, Math.sin(angle / 2), 0, Math.cos(angle / 2)];
export const aboutZ = (angle: number): Quaternion => [0, 0, Math.sin(angle / 2), Math.cos(angle / 2)];

/** Which way it faces */
export function forward([x, y, z, w]: Quaternion): Vector {
  return [-2 * (x * z + w * y), -2 * (y * z - w * x), 2 * (x * x + y * y) - 1];
}

/** The angle between two rotations */
export function angleBetween(a: Quaternion, b: Quaternion): number {
  const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  return 2 * Math.acos(Math.min(1, Math.abs(dot)));
}

/** How far one view is turned about where it faces from another, anticlockwise. Undefined if it's too far round to tell */
export function rollBetween(from: Quaternion, to: Quaternion): number | undefined {
  const [, , z, w] = multiply(inverse(from), to);
  return Math.hypot(z, w) < 0.5 ? undefined : 2 * Math.atan(z / w);
}

/** The angle between two ways of facing */
export function angleApart(a: Vector, b: Vector): number {
  const cross = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  return Math.atan2(Math.hypot(...cross), a[0] * b[0] + a[1] * b[1] + a[2] * b[2]);
}

/** Where it's facing as a turn to the left and then up, and how far it leans from being level there, anticlockwise */
export function levelOf(at: Quaternion): { left: number; up: number; level: Quaternion; lean: number } {
  const [x, y, z] = forward(at);
  const [left, up] = [Math.atan2(-x, -z), Math.asin(Math.max(-1, Math.min(1, y)))];
  const level = multiply(aboutY(left), aboutX(up));
  const [, , sine, cosine] = multiply(inverse(level), at);
  const lean = 2 * Math.atan2(sine, cosine);
  return { left, up, level, lean: Math.atan2(Math.sin(lean), Math.cos(lean)) };
}

export const inverse = ([x, y, z, w]: Quaternion): Quaternion => [-x, -y, -z, w];

/** Part of the way from one rotation to another, from 0 to 1. Close enough to even for easing */
export function toward(a: Quaternion, b: Quaternion, part: number): Quaternion {
  const same = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1;
  const mix = (i: 0 | 1 | 2 | 3) => a[i] * (1 - part) + b[i] * same * part;
  const [x, y, z, w] = [mix(0), mix(1), mix(2), mix(3)];
  const size = Math.hypot(x, y, z, w);
  return [x / size, y / size, z / size, w / size];
}

/** How far one rotation's view is to the left of another's, and above it, as the other sees it. In degrees */
export function offsetFrom(from: Quaternion, to: Quaternion): { left: number; up: number } {
  const [x, y, z] = forward(multiply(inverse(from), to));
  return { left: Math.atan2(-x, -z) / DEGREES, up: Math.asin(Math.max(-1, Math.min(1, y))) / DEGREES };
}
