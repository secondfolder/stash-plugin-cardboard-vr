import { storage } from "./storage.ts";
import { type Display, warnOnce } from "./vr-internals.ts";

/** Where the display keeps the chosen viewer. If it holds one the library doesn't know, making the display throws */
const LIBRARY_KEY = "WEBVR_CARDBOARD_VIEWER";
const OUR_KEY = "cardboard-vr-viewer";
const CUSTOM = "CardboardVrCustom";

/** The library's two headsets, which bend the picture differently. Most are made like the second */
export type Headset = "CardboardV1" | "CardboardV2";

/** Call before there's a display */
export const forgetLibraryViewer = () => storage.remove(LIBRARY_KEY);

/** It's for this phone. Older versions saved it with more after its name */
export const headset = (): Headset => (storage.get(OUR_KEY)?.startsWith("CardboardV1") ? "CardboardV1" : "CardboardV2");

/** Takes effect once the viewer's applied */
export const chooseHeadset = (chosen: Headset): void => storage.set(OUR_KEY, chosen);

/** Sets the lenses: the chosen headset's, and as far apart as the setting says if there is one */
export function applyViewer(display: Display, lensDistanceMm?: number): void {
  const standard = display.deviceInfo_?.constructor.Viewers?.[headset()];
  if (!standard || !display.onViewerChanged_) {
    return warnOnce("The Cardboard display has changed, so the lenses may not line up.");
  }
  const params = { ...standard, id: CUSTOM, interLensDistance: (lensDistanceMm ?? 0) / 1000 };
  display.onViewerChanged_(lensDistanceMm ? new standard.constructor(params) : standard);
}
