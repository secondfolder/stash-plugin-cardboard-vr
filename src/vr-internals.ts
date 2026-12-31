import type { ScreenParams } from "./optics.ts";
import type { Quaternion } from "./quaternion.ts";

/**
 * The parts of Stash's player and VR libraries this plugin uses. None of it is a public API, so it's all described here,
 * and anything that may be missing is read through a function that checks.
 *
 * @see docs/vr-internals.md
 */

export interface Matrix4 {
  copy(m: Matrix4): Matrix4;
  invert(): Matrix4;
  getInverse?(m: Matrix4): Matrix4;
}

/** The videojs-vr plugin's object: one per player */
export interface Vr {
  camera?: {
    matrixWorld: Matrix4;
    quaternion: { set(x: number, y: number, z: number, w: number): void };
    updateMatrixWorld(): void;
  };
  /** Set some time after `initialized`, once the browser has listed its displays */
  vrDisplay?: Display | null;
  controls3d?: Controls | null;
  /** Made anew each time the VR player starts, and still set after it's been removed from the page */
  renderedCanvas?: HTMLCanvasElement;
  initialized_?: boolean;
  /** "NONE" when it's off, and "AUTO" until a video has loaded */
  currentProjection_?: string;
  init(): void;
  on(event: string, listener: () => void): void;
}

/** Turns the camera, each time a frame is drawn. A new one each time the VR player starts */
export interface Controls {
  update(): void;
  /** The phone's last angle, which the next is compared with */
  lastAngle_?: unknown;
}

export interface Player {
  el(): Element;
  play(): Promise<void> | undefined;
  hasStarted?(): boolean;
  vr?: () => Vr;
  usingPlugin?(name: string): boolean;
  on(event: string, listener: () => void): void;
  isFullWindow?: boolean;
  docOrigOverflow?: string;
  enterFullWindow?(): void;
}

/** The Cardboard display, from cardboard-vr-display. One for the whole page, whatever players come and go */
export interface Display {
  isPresenting: boolean;
  layer_?: { source: HTMLCanvasElement } | null;
  submitFrame(...args: unknown[]): void;
  exitPresent(): Promise<void>;
  poseSensor_?: { getOrientation(): ArrayLike<number> | null };
  deviceInfo_?: {
    constructor: { Viewers?: Record<string, Viewer> };
    getFieldOfViewLeftEye?(): { upDegrees: number; downDegrees: number };
  };
  /** What it knows about phones' screens. An online list may replace its own later on, which calculates again */
  dpdb_?: { calcDeviceParams_(): ScreenParams | null; recalculateDeviceParams_(): void };
  /** The menu behind the gear */
  viewerSelector_?: {
    dialog: HTMLElement;
    selectedKey: string;
    createDialog_(viewers: Record<string, Viewer>): HTMLElement;
    hide(): void;
    onChange(listener: (viewer: Viewer) => void): void;
  };
  onViewerChanged_?(viewer: Viewer): void;
}

/** A headset's lenses */
export interface Viewer {
  constructor: new (params: Viewer) => Viewer;
  id: string;
  label: string;
  /** In metres */
  interLensDistance: number;
}

const warned = new Set<string>();
/** Says once that something couldn't be done, so a changed library is noticed but doesn't fill the console */
export function warnOnce(message: string): void {
  if (warned.has(message)) return;
  warned.add(message);
  console.warn(`[Cardboard VR] ${message}`);
}

/** The canvas Cardboard mode is showing, if it's on */
export function presentedCanvas(display: Display | undefined): HTMLCanvasElement | undefined {
  return (display?.isPresenting && display.layer_?.source) || undefined;
}

/** Which way the phone is facing, going by its motion. Undefined until it says */
export function headOrientation(display: Display | undefined): Quaternion | undefined {
  if (!display?.poseSensor_?.getOrientation) {
    if (display) warnOnce("The Cardboard display has changed, so the video won't follow your head properly.");
    return undefined;
  }
  const [x, y, z, w] = Array.from(display.poseSensor_.getOrientation() ?? []);
  if (x === undefined || y === undefined || z === undefined || w === undefined) return undefined;
  return [x, y, z, w];
}

export async function findDisplay(): Promise<Display | undefined> {
  // The VR library adds this to browsers without it, which includes every iPhone
  const { getVRDisplays } = navigator as { getVRDisplays?: () => Promise<Display[]> };
  if (!getVRDisplays) return undefined;
  return (await getVRDisplays.call(navigator))[0];
}

/**
 * The player's VR plugin. ⚠️ Call this once and keep the result: once a player is disposed, `player.vr()` makes a new
 * plugin instead, and throws.
 */
export function findVr(player: Player): Vr | undefined {
  if (!player.vr || player.usingPlugin?.("vr") === false) return undefined;
  return player.vr();
}
