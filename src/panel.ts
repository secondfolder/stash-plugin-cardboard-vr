import { aboutX, DEGREES, forward, inverse, multiply, type Quaternion } from "./quaternion.ts";
import { Spin } from "./spin.ts";
import type { ThreeParts } from "./three-parts.ts";
import type { Mesh, Vr } from "./vr-internals.ts";

/** In front of the video, and at a comfortable distance to look at, in metres */
const DISTANCE = 3;

/** A flat picture that hangs in front of the video, the same for both eyes */
export class Panel {
  readonly context: CanvasRenderingContext2D;
  private readonly mesh: Mesh;
  private facing: Quaternion = [0, 0, 0, 1];
  /** Where the camera was facing when it was put there */
  private from: Quaternion = [0, 0, 0, 1];
  /** The same, turned with the phone since */
  private spun: Quaternion = [0, 0, 0, 1];
  private below = 0;
  private spin = new Spin();

  get placedFrom(): Quaternion {
    return this.from;
  }
  private readonly scale: number;

  /** @param degrees How wide it looks */
  constructor(
    parts: ThreeParts,
    vr: Vr,
    readonly width: number,
    readonly height: number,
    degrees: number,
    order: number,
  ) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("There's no canvas to draw the menu on");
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
    this.spin = new Spin();
    this.hang(camera);
  }

  /** Call for every frame to have it turn as the phone's spun, and stay the same way up as the view */
  spinWith(camera: Quaternion, now: number): void {
    const spun = this.spin.follow(this.spun, camera, now);
    if (spun !== this.spun) this.hang(spun);
  }

  private hang(spun: Quaternion): void {
    this.spun = spun;
    this.facing = multiply(spun, aboutX(-this.below * DEGREES));
    const [x, y, z] = forward(this.facing);
    this.mesh.position.set(x * DISTANCE, y * DISTANCE, z * DISTANCE);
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

  /** Where on it the camera is looking, which may be off its edges. Undefined if it's looking away from it */
  lookedAt(camera: Quaternion): { x: number; y: number } | undefined {
    const [x, y, z] = forward(multiply(inverse(this.facing), camera));
    if (z > -0.2) return undefined;
    const reach = DISTANCE / -z / this.scale;
    return { x: this.width / 2 + x * reach, y: this.height / 2 - y * reach };
  }
}
