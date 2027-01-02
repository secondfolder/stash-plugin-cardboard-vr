import { aboutX, aboutY, multiply, type Quaternion } from "./quaternion.ts";
import { type Display, warnOnce } from "./vr-internals.ts";

type Info = Display["deviceInfo_"];
type Size = { width: number; height: number };

/** How far an eye sees each way, as how far out that is a metre ahead */
function edgesFor(info: Info): { left: number; right: number; up: number; down: number } | undefined {
  const seen = info?.getFieldOfViewLeftEye?.();
  if (!seen) return undefined;
  const out = (degrees: number) => Math.tan((degrees * Math.PI) / 180);
  return {
    ...{ left: out(seen.leftDegrees), right: out(seen.rightDegrees) },
    ...{ up: out(seen.upDegrees), down: out(seen.downDegrees) },
  };
}

/** How much of the window's width and height the eye's picture takes up, to be as big as it can without being stretched */
function partOf(window: Size, { left, right, up, down }: NonNullable<ReturnType<typeof edgesFor>>) {
  const shape = (left + right) / (up + down) / (window.width / window.height);
  return { across: Math.min(1, shape), down: Math.min(1, 1 / shape) };
}

/**
 * Which way to turn from straight ahead to look at a place in the eye's picture, as `throughLens` has it for the lenses
 *
 * @param x, y In pixels from the window's top left
 */
export function throughOneEye(info: Info, { x, y, width, height }: Size & { x: number; y: number }) {
  const edges = edgesFor(info);
  if (!edges) return undefined;
  const part = partOf({ width, height }, edges);
  const across = (x / width - 0.5) / part.across + 0.5;
  const down = (y / height - 0.5) / part.down + 0.5;
  const right = across * (edges.left + edges.right) - edges.left;
  const up = edges.up - down * (edges.up + edges.down);
  const facing: Quaternion = multiply(aboutY(-Math.atan(right)), aboutX(Math.atan(up / Math.hypot(right, 1))));
  return facing;
}

/**
 * Where the display is to draw its picture of what both eyes see, which is flat until this bends it for the lenses. Here
 * the left eye's fills the window, and the right eye's is off the edge of it.
 *
 * @param across, down How many points each eye's has
 * @returns For each point: where it is, from -1 to 1, and then which part of which eye's picture goes there
 */
export function oneEyePoints(across: number, down: number, window: Size, info: Info): Float32Array | undefined {
  const edges = edgesFor(info);
  if (!edges) return undefined;
  const part = partOf(window, edges);
  const points: number[] = [];
  for (const eye of [0, 1]) {
    for (let j = 0; j < down; j++) {
      for (let i = 0; i < across; i++) {
        const [s, t] = [i / (across - 1), j / (down - 1)];
        points.push(eye ? 2 : (2 * s - 1) * part.across, eye ? 2 : (2 * t - 1) * part.down, s, t, eye);
      }
    }
  }
  return new Float32Array(points);
}

const shown = new WeakSet<Display>();
/** Shows what the left eye sees through its lens, in place of what's on the phone's screen. For trying things on a computer */
export function showOneEye(display: Display): void {
  if (shown.has(display)) return;
  shown.add(display);
  const { beginPresent_, config } = display;
  const changed = () => warnOnce("The Cardboard display has changed, so what one eye sees can't be shown.");
  if (!beginPresent_ || !config) return changed();
  // The line between the eyes, and the back arrow along with it
  config.CARDBOARD_UI_DISABLED = true;
  const size = () => ({ width: window.innerWidth, height: window.innerHeight });
  const layOut = () => {
    if (display.distorter_ && display.deviceInfo_) display.distorter_.updateDeviceInfo?.(display.deviceInfo_);
  };
  // There's a new one each time it starts
  display.beginPresent_ = () => {
    beginPresent_.call(display);
    const { distorter_: bender } = display;
    const bend = bender?.computeMeshVertices_;
    if (!bender || !bend || !bender.updateDeviceInfo) return changed();
    bender.computeMeshVertices_ = (across, down, info) =>
      oneEyePoints(across, down, size(), info) ?? bend.call(bender, across, down, info);
    layOut();
  };
  window.addEventListener("resize", layOut);
}
