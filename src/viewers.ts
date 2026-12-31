import { type Display, type Viewer, warnOnce } from "./vr-internals.ts";

/** Where the display keeps the chosen viewer. If it holds one the library doesn't know, making the display throws */
const LIBRARY_KEY = "WEBVR_CARDBOARD_VIEWER";
const OUR_KEY = "cardboard-vr-viewer";
const DEFAULT = "CardboardV2";
const CUSTOM = "CardboardVrCustom";

/** Storage can be turned off, and then throws */
const storage = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
    } catch {}
  },
  remove(key: string): void {
    try {
      localStorage.removeItem(key);
    } catch {}
  },
};

/** Call before there's a display */
export const forgetLibraryViewer = () => storage.remove(LIBRARY_KEY);

/** The choice is kept with the lens distance it was made with, so that changing the setting takes effect */
const remembered = (id: string, lensDistanceMm?: number) => `${id}@${lensDistanceMm ?? ""}`;

function chosenViewer(viewers: Record<string, Viewer>, lensDistanceMm?: number): string {
  const saved = storage.get(OUR_KEY);
  const match = Object.keys(viewers).find((id) => saved === remembered(id, lensDistanceMm));
  return match ?? (viewers[CUSTOM] ? CUSTOM : DEFAULT);
}

const listening = new WeakSet<Display>();
let distanceInUse: number | undefined;

/** Sets the lenses: those chosen from the display's own menu (the gear), or a viewer made for the lens distance setting */
export function applyViewer(display: Display, lensDistanceMm?: number): void {
  const viewers = display.deviceInfo_?.constructor.Viewers;
  const selector = display.viewerSelector_;
  const standard = viewers?.[DEFAULT];
  if (!viewers || !standard || !selector?.createDialog_ || !display.onViewerChanged_) {
    return warnOnce("The Cardboard display has changed, so the lenses may not line up.");
  }
  distanceInUse = lensDistanceMm;
  delete viewers[CUSTOM];
  if (lensDistanceMm) {
    const label = `Custom (${lensDistanceMm} mm between lenses)`;
    const params = { ...standard, id: CUSTOM, label, interLensDistance: lensDistanceMm / 1000 };
    viewers[CUSTOM] = new standard.constructor(params);
  }
  const id = chosenViewer(viewers, lensDistanceMm);
  // The menu lists the viewers there were when it was made
  selector.hide();
  selector.dialog = selector.createDialog_(viewers);
  selector.selectedKey = id;
  const viewer = viewers[id];
  if (viewer) display.onViewerChanged_(viewer);

  if (listening.has(display)) return;
  listening.add(display);
  selector.onChange((chosen) => {
    storage.set(OUR_KEY, remembered(chosen.id, distanceInUse));
    // The library saves it itself straight after this
    queueMicrotask(forgetLibraryViewer);
  });
}
