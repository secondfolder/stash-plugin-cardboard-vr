import { doNothing } from "./do-nothing.ts";
import { posing } from "./platform.ts";
import { type Display, type Player, type Vr, warnOnce } from "./vr-internals.ts";

/** Which part of the picture each eye gets: how far from its left and bottom, and how wide and high */
const LEFT_EYE = [0, 0, 0.5, 1];
const RIGHT_EYE = [0.5, 0, 0.5, 1];

const patched = new WeakSet<Display>();

/**
 * On Android, the display only works in the browser's fullscreen, which only a tap can ask for. So it couldn't go on to
 * the next video, or start again as another kind of VR. This has it start and stop as it does on iPhones, which is without.
 */
export function presentWithoutFullscreen(display: Display): void {
  if (patched.has(display)) return;
  patched.add(display);
  const { requestPresent, endPresent_, fireVRDisplayPresentChange_ } = display;
  if (!requestPresent || !endPresent_ || !fireVRDisplayPresentChange_ || !display.wrapForFullscreen) {
    return warnOnce("The Cardboard display has changed, so Cardboard mode may end when the video changes.");
  }
  display.wrapForFullscreen = (canvas) => canvas;
  display.requestPresent = async (layers) => {
    const source = layers[0]?.source;
    // When it's on already, all it does is to change which canvas it's showing
    const starting = !display.isPresenting && source;
    if (starting) {
      display.layer_ = { source, leftBounds: [...LEFT_EYE], rightBounds: [...RIGHT_EYE] };
      display.isPresenting = true;
    }
    await requestPresent.call(display, layers);
    if (starting) fireVRDisplayPresentChange_.call(display);
  };
  display.exitPresent = async () => {
    if (!display.isPresenting) throw new Error("Cardboard mode isn't on.");
    display.isPresenting = false;
    display.layer_ = null;
    endPresent_.call(display);
    fireVRDisplayPresentChange_.call(display);
  };
}

/**
 * Newer versions of the VR library only look for a headset by way of WebXR if the browser has it, as Chrome on Android
 * does, and then never find the Cardboard display. Call once the VR player has started
 */
export function giveDisplay(vr: Vr, display: Display): void {
  if (!vr.controls3d || vr.vrDisplay) return;
  vr.vrDisplay = display;
  // Or its own button would still go by way of WebXR
  vr.webXRSupported_ = false;
}

type LockableOrientation = ScreenOrientation & { lock?(orientation: string): Promise<void> };

/**
 * Fills the screen with the player, on its side, so the lenses line up. Cardboard mode goes on without if the browser
 * won't, only with its bars there. It has to be soon after a tap.
 *
 * @param left Called when the viewer leaves fullscreen, as Android's own way of going back does
 * @returns What undoes it
 */
export function fillScreen(player: Player, left: () => void): () => void {
  const orientation = screen.orientation as LockableOrientation | undefined;
  const wasFull = !!document.fullscreenElement;
  let done = false;
  let locked = false;
  const changed = () => {
    // Stash also leaves it when the phone's turned upright, which can only be if it isn't locked. That's no reason to stop.
    // A computer can't be locked, and there it's the Escape key
    if (!document.fullscreenElement && (locked || posing)) left();
  };
  const fill = async () => {
    try {
      if (!wasFull) await player.requestFullscreen?.({ navigationUI: "hide" });
      if (done) return leave();
      // The way round that the display's arrow and gear are for
      await orientation?.lock?.("landscape-primary");
      locked = !done && !!orientation?.lock;
      if (done) orientation?.unlock();
    } catch {
      // Not allowed, or the browser can't. The picture's turned instead if the page is upright
    }
  };
  const leave = () => {
    if (!wasFull && document.fullscreenElement) void document.exitFullscreen().catch(doNothing);
  };
  document.addEventListener("fullscreenchange", changed);
  void fill();
  return () => {
    done = true;
    document.removeEventListener("fullscreenchange", changed);
    if (locked) orientation?.unlock();
    leave();
  };
}

/**
 * Firefox may not have `window.orientation`, which the VR library and this plugin go by, nor its event. Call before
 * there's a player.
 */
export function addWindowOrientation(): void {
  if ("orientation" in window || !screen.orientation) return;
  const { orientation } = screen;
  // How far the page is turned, clockwise. The older one counts from -90 to 180
  const get = () => (orientation.angle === 270 ? -90 : orientation.angle);
  Object.defineProperty(window, "orientation", { get, configurable: true });
  orientation.addEventListener("change", () => window.dispatchEvent(new Event("orientationchange")));
}
