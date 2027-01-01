import { USUAL } from "./depth.ts";
import { aboutX, aboutZ, DEGREES, forward, inverse, multiply, type Quaternion } from "./quaternion.ts";
import type { ThreeParts } from "./three-parts.ts";
import type { Mesh, Vr } from "./vr-internals.ts";

/** What its shape is made for, in metres. It's made bigger or smaller for others, to look the same size */
const DISTANCE = 1;

/** A flat picture that hangs in front of the video, the same for both eyes */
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
   */
  constructor(
    parts: ThreeParts,
    vr: Vr,
    readonly width: number,
    readonly height: number,
    degrees: number,
    order: number,
    detail = 1,
  ) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(width * detail);
    canvas.height = Math.round(height * detail);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("There's no canvas to draw the menu on");
    context.scale(detail, detail);
    this.context = context;
    this.scale = (2 * DISTANCE * Math.tan((degrees / 2) * DEGREES)) / width;
    const [x, y] = [(width / 2) * this.scale, (height / 2) * this.scale];
    const corners = [-x, y, 0, x, y, 0, -x, -y, 0, x, -y, 0];
    this.mesh = parts.makeMesh(corners, [0, 1, 1, 1, 0, 0, 1, 0], [0, 2, 1, 2, 3, 1], canvas);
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

  /** How far away it is where the camera's looking. Its sides are further than its middle, as it's flat */
  distanceAt(camera: Quaternion): number {
    const [, , z] = forward(multiply(inverse(this.facing), camera));
    return this.distance / Math.max(0.5, -z);
  }

  /** Where on it the camera is looking, which may be off its edges. Undefined if it's looking away from it */
  lookedAt(camera: Quaternion): { x: number; y: number } | undefined {
    const [x, y, z] = forward(multiply(inverse(this.facing), camera));
    if (z > -0.2) return undefined;
    const reach = DISTANCE / -z / this.scale;
    return { x: this.width / 2 + x * reach, y: this.height / 2 - y * reach };
  }
}
