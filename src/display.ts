import { presentWithoutFullscreen } from "./android.ts";
import { PICTURE_PERCENT } from "./menu.ts";
import { showOneEye } from "./one-eye.ts";
import { androidScreenParams, screenParams, usualScreenParams, withPicture } from "./optics.ts";
import { oneEye, phone, posing } from "./platform.ts";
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
    const params = oneEye
      ? usualScreenParams(width, height, ratio)
      : phone === "android"
        ? (fromList.call(list) ?? androidScreenParams(width, height, ratio))
        : (screenParams(width, height, ratio) ?? fromList.call(list));
    return params && withPicture(params, picturePercent());
  };
  list.recalculateDeviceParams_();
}

/** Any more across than this is a lot of work for little gain. No iPhone has many more */
const MOST_PIXELS = 2900;
/** The display draws half the pixels the screen has, across and down, which makes words hard to read through lenses */
export function drawSharply(display: Display): void {
  const { config } = display;
  if (!config?.BUFFER_SCALE || !display.bufferScale_) return;
  const across = Math.max(screen.width, screen.height) * window.devicePixelRatio;
  const scale = Math.max(config.BUFFER_SCALE, Math.min(1, MOST_PIXELS / across));
  config.BUFFER_SCALE = scale;
  display.bufferScale_ = scale;
}

const withoutGear = new WeakSet<Display>();
/** The menu has all that the display's gear does. Turning it off in the display's settings would take the back arrow too */
export function hideGear(display: Display): void {
  const { beginPresent_ } = display;
  if (!beginPresent_ || withoutGear.has(display)) return;
  withoutGear.add(display);
  // There's a new one each time it starts, and it works out its shapes again whenever the size changes
  display.beginPresent_ = () => {
    beginPresent_.call(display);
    const { cardboardUI_: buttons } = display;
    if (!buttons?.onResize) return;
    const { onResize } = buttons;
    buttons.onResize = () => {
      onResize.call(buttons);
      buttons.gearVertexCount = 0;
    };
    buttons.gearVertexCount = 0;
  };
}

/** The page's Cardboard display, with what's wrong with it fixed */
export async function readyDisplay(): Promise<Display | undefined> {
  const display = await findDisplay();
  if (display) {
    guardVertexArray(display);
    if (phone === "android") presentWithoutFullscreen(display);
    measureScreen(display);
    drawSharply(display);
    hideGear(display);
    if (oneEye) showOneEye(display);
  }
  return display;
}

let moved = false;
/** The display says it's facing somewhere even when it's had no motion, so this says whether to believe it. A computer has its mouse */
export const hasMotion = () => moved || posing;
export function watchForMotion(): void {
  window.addEventListener("devicemotion", ({ rotationRate }) => {
    if (typeof rotationRate?.alpha === "number") moved = true;
  });
}
