import { screenParams } from "./optics.ts";
import { guardVertexArray } from "./render-fixes.ts";
import { type Display, findDisplay, warnOnce } from "./vr-internals.ts";

const measured = new WeakSet<Display>();
/** The display doesn't know newer iPhones, and takes them for a much smaller iPhone 6 */
function measureScreen(display: Display): void {
  if (measured.has(display)) return;
  measured.add(display);
  const { dpdb_: list } = display;
  if (!list?.calcDeviceParams_) return warnOnce("The Cardboard display has changed, so the lenses may not line up.");
  const fromList = list.calcDeviceParams_;
  list.calcDeviceParams_ = () =>
    screenParams(screen.width, screen.height, window.devicePixelRatio) ?? fromList.call(list);
  list.recalculateDeviceParams_();
}

/** The page's Cardboard display, with what's wrong with it fixed */
export async function readyDisplay(): Promise<Display | undefined> {
  const display = await findDisplay();
  if (display) {
    guardVertexArray(display);
    measureScreen(display);
  }
  return display;
}

let moved = false;
/** The display says it's facing somewhere even when it's had no motion, so this says whether to believe it */
export const hasMotion = () => moved;
export function watchForMotion(): void {
  window.addEventListener("devicemotion", ({ rotationRate }) => {
    if (rotationRate?.alpha != null) moved = true;
  });
}
