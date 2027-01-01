import { presentWithoutFullscreen } from "./android.ts";
import { androidScreenParams, screenParams } from "./optics.ts";
import { phone } from "./platform.ts";
import { guardVertexArray } from "./render-fixes.ts";
import { type Display, findDisplay, warnOnce } from "./vr-internals.ts";

const measured = new WeakSet<Display>();
/** The display doesn't know newer phones, and takes them for much smaller ones */
function measureScreen(display: Display): void {
  if (measured.has(display)) return;
  measured.add(display);
  const { dpdb_: list } = display;
  if (!list?.calcDeviceParams_) return warnOnce("The Cardboard display has changed, so the lenses may not line up.");
  const fromList = list.calcDeviceParams_;
  list.calcDeviceParams_ = () => {
    const { width, height } = screen;
    if (phone === "android") return fromList.call(list) ?? androidScreenParams(width, height, window.devicePixelRatio);
    return screenParams(width, height, window.devicePixelRatio) ?? fromList.call(list);
  };
  list.recalculateDeviceParams_();
}

/** The page's Cardboard display, with what's wrong with it fixed */
export async function readyDisplay(): Promise<Display | undefined> {
  const display = await findDisplay();
  if (display) {
    guardVertexArray(display);
    if (phone === "android") presentWithoutFullscreen(display);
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
