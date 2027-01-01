import { presentWithoutFullscreen } from "./android.ts";
import { PICTURE_PERCENT } from "./menu.ts";
import { androidScreenParams, screenParams, withPicture } from "./optics.ts";
import { phone } from "./platform.ts";
import { guardVertexArray } from "./render-fixes.ts";
import { storage } from "./storage.ts";
import { type Display, findDisplay, warnOnce } from "./vr-internals.ts";

const PICTURE_KEY = "cardboard-vr-picture-percent";

/** How big the viewer has made the picture. It's for this phone, as what it makes up for is the phone's doing */
export function picturePercent(): number {
  const saved = Number(storage.get(PICTURE_KEY));
  return saved >= PICTURE_PERCENT.least && saved <= PICTURE_PERCENT.most ? saved : 100;
}

/** Changes it at once. Everything that depends on the screen's size is worked out again, and not only the picture's size */
export function setPicturePercent(display: Display, percent: number): void {
  if (percent === 100) storage.remove(PICTURE_KEY);
  else storage.set(PICTURE_KEY, String(Math.max(PICTURE_PERCENT.least, Math.min(PICTURE_PERCENT.most, percent))));
  display.dpdb_?.recalculateDeviceParams_?.();
}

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
    const ratio = window.devicePixelRatio;
    const params =
      phone === "android"
        ? (fromList.call(list) ?? androidScreenParams(width, height, ratio))
        : (screenParams(width, height, ratio) ?? fromList.call(list));
    return params && withPicture(params, picturePercent());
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
    if (typeof rotationRate?.alpha === "number") moved = true;
  });
}
