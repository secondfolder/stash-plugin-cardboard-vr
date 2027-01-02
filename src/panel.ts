import { USUAL } from "./depth.ts";
import { aboutX, aboutY, aboutZ, DEGREES, forward, inverse, multiply, type Quaternion } from "./quaternion.ts";
import type { ThreeParts } from "./three-parts.ts";
import type { Mesh, Vr } from "./vr-internals.ts";

type Direction = { x: number; y: number; z: number /** How much of it is straight at the panel */; ahead: number };

/** What its shape is made for, in metres. It's made bigger or smaller for others, to look the same size */
const DISTANCE = 1;

/** Few enough to be quick, and too many to see the corners between them */
const DEGREES_PER_COLUMN = 4;

/**
 * A picture that hangs in front of the video, the same for both eyes. It curves around the viewer, so that its sides are
 * as near as its middle. Otherwise they'd look squeezed, and eyes would have to adjust on the way there.
 *
 * Something tall is better flat, as what's straight across a curved one looks bent from above or below it.
 */
export class Panel {
  readonly context: CanvasRenderingContext2D;
  private readonly mesh: Mesh;
  private facing: Quaternion = [0, 0, 0, 1];
  /** Where the camera was facing when it was put there */
  private from: Quaternion = [0, 0, 0, 1];
  private below = 0;
  /** Where it's been put, before it's hung lower */
  private put: Quaternion = [0, 0, 0, 1];
  private away = USUAL;

  /** How far away it seems, in metres */
  get distance(): number {
    return this.away;
  }
  set distance(distance: number) {
    if (distance === this.away) return;
    this.away = distance;
    this.hang(this.put);
  }

  get placedFrom(): Quaternion {
    return this.from;
  }
  private readonly scale: number;

  /**
   * @param degrees How wide it looks
   * @param detail How many pixels there really are for each one that's drawn on, across and down
   * @param flat Its middle looks the same size as if it was curved, and its sides a little smaller
   */
  constructor(
    parts: ThreeParts,
    vr: Vr,
    readonly width: number,
    readonly height: number,
    degrees: number,
    order: number,
    detail = 1,
    private readonly flat = false,
  ) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(width * detail);
    canvas.height = Math.round(height * detail);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("There's no canvas to draw the menu on");
    context.scale(detail, detail);
    this.context = context;
    this.scale = (degrees * DEGREES * DISTANCE) / width;
    const columns = flat ? 1 : Math.ceil(degrees / DEGREES_PER_COLUMN);
    const top = (height / 2) * this.scale;
    const edges = Array.from({ length: columns + 1 }, (_, i) => i / columns);
    const points = edges.flatMap((across) => {
      const angle = (across - 0.5) * degrees * DEGREES;
      const [x, z] = flat ? [DISTANCE * angle, 0] : [DISTANCE * Math.sin(angle), DISTANCE * (1 - Math.cos(angle))];
      return [x, top, z, x, -top, z];
    });
    const places = edges.flatMap((across) => [across, 1, across, 0]);
    const triangles = edges.slice(1).flatMap((_, i) => [0, 1, 2, 1, 3, 2].map((corner) => 2 * i + corner));
    this.mesh = parts.makeMesh(points, places, triangles, canvas);
    this.mesh.renderOrder = order;
    this.mesh.visible = false;
    vr.scene?.add(this.mesh);
  }

  /** Puts it where the camera would be facing, or so many degrees below that */
  place(camera: Quaternion, below = 0): void {
    this.from = camera;
    this.below = below;
    this.hang(camera);
  }

  /** Goes where another one is */
  replace(other: Panel): void {
    this.from = other.from;
    this.below = other.below;
    this.away = other.away;
    this.hang(other.put);
  }

  /** Turns it about the middle of where the camera was, by so much more than when it was put there */
  spin(angle: number): void {
    this.hang(multiply(this.from, aboutZ(angle)));
  }

  private hang(from: Quaternion): void {
    this.put = from;
    this.facing = multiply(from, aboutX(-this.below * DEGREES));
    const [x, y, z] = forward(this.facing);
    this.mesh.position.set(x * this.distance, y * this.distance, z * this.distance);
    const scale = this.distance / DISTANCE;
    this.mesh.scale.set(scale, scale, scale);
    this.mesh.quaternion.set(...this.facing);
  }

  /** Call after drawing on it */
  drawn(): void {
    this.mesh.material.map.needsUpdate = true;
  }

  get visible(): boolean {
    return this.mesh.visible;
  }
  set visible(visible: boolean) {
    this.mesh.visible = visible;
  }

  /** From 0 to 1, where the video shows through anything less */
  set opacity(opacity: number) {
    this.mesh.material.opacity = opacity;
  }

  /** How far away it is where the camera's looking. Its top and bottom are further than its middle */
  distanceAt(camera: Quaternion): number {
    return this.distance / Math.max(0.5, this.towards(camera).ahead);
  }

  /** Which way the camera's looking, from facing its middle, and how much of that is straight at the panel */
  private towards(camera: Quaternion): Direction {
    const [x, y, z] = forward(multiply(inverse(this.facing), camera));
    return { x, y, z, ahead: this.flat ? -z : Math.hypot(x, z) };
  }

  /** How many degrees above its middle the camera is looking. Undefined if it's looking away from it */
  aboveMiddle(camera: Quaternion): number | undefined {
    const { y, z, ahead } = this.towards(camera);
    return z > 0 ? undefined : Math.atan2(y, ahead) / DEGREES;
  }

  /**
   * Where on it the camera is looking, which may be off its edges. Undefined if it's looking away from it
   *
   * @param eye For where it is in one eye's picture, as each sees something near in another place: how far that eye is to
   *   the right of the middle of the head, in metres, and which way the head's facing
   */
  lookedAt(camera: Quaternion, eye?: { right: number; head: Quaternion }): { x: number; y: number } | undefined {
    const toward = this.towards(camera);
    if (toward.z > 0 || toward.ahead < 0.2) return undefined;
    const { x, y, z, ahead } = eye ? this.fromEye(toward, eye) : toward;
    const reach = DISTANCE / this.scale;
    const across = this.flat ? x / ahead : Math.atan2(x, -z);
    return { x: this.width / 2 + across * reach, y: this.height / 2 - (y / ahead) * reach };
  }

  /** Which way it is from between the eyes to what's that way from one of them */
  private fromEye({ x, y, z }: Direction, { right, head }: { right: number; head: Quaternion }): Direction {
    const aside = forward(multiply(multiply(inverse(this.facing), head), aboutY(-Math.PI / 2)));
    const [ex, ey, ez] = aside.map((part) => (part * right) / this.distance) as [number, number, number];
    // How far along it gets to the panel, which is 1 away all around, or only straight ahead if it's flat
    const across = x * x + z * z;
    const along = ex * x + ez * z;
    const reach = this.flat
      ? (-1 - ez) / z
      : (Math.sqrt(Math.max(0, along * along - across * (ex * ex + ez * ez - 1))) - along) / across;
    const at = { x: ex + reach * x, y: ey + reach * y, z: ez + reach * z };
    return { ...at, ahead: this.flat ? -at.z : Math.hypot(at.x, at.z) };
  }
}
