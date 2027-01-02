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
    /** Nothing closer than this is drawn, in metres */
    near: number;
    matrixWorld: Matrix4;
    /** The library's controls swing it around a place a metre ahead, which takes it out of the middle */
    position: { x: number; y: number; z: number; set(x: number, y: number, z: number): void };
    quaternion: {
      x: number;
      y: number;
      z: number;
      w: number;
      set(x: number, y: number, z: number, w: number): void;
    };
    updateMatrixWorld(): void;
    layers: Layers;
  };
  scene?: Scene;
  /** What the video's drawn on. Of two, for stereo video, this is one */
  movieScreen?: Mesh;
  /** Set some time after `initialized`, once the browser has listed its displays */
  vrDisplay?: Display | null;
  controls3d?: Controls | null;
  /** Made anew each time the VR player starts, and still set after it's been removed from the page */
  renderedCanvas?: HTMLCanvasElement;
  initialized_?: boolean;
  /** Newer versions only */
  webXRSupported_?: boolean;
  videoTexture?: Texture;
  renderer?: {
    /** What colours are changed to as they're drawn. Newer versions only */
    outputColorSpace?: string;
  };
  /** The video's poster, which is shown instead of it until it plays. Newer versions only */
  posterTexture?: unknown;
  usingPoster?: boolean;
  /** "NONE" when it's off, and "AUTO" until a video has loaded */
  currentProjection_?: string;
  setProjection(projection: string): void;
  init(): void;
  on(event: string, listener: () => void): void;
}

/** The parts of three.js that are used, in either version */
export interface Layers {
  set(layer: number): void;
  enable(layer: number): void;
}
export interface Scene {
  add(mesh: Mesh): void;
  traverse(
    visit: (object: {
      material?: { map?: unknown; needsUpdate: boolean };
      geometry?: Geometry;
      quaternion?: { x: number; y: number; z: number; w: number };
      scale?: { x: number; y: number; z: number };
    }) => void,
  ): void;
}
export interface BufferAttribute {
  constructor: new (values: ArrayLike<number>, size: number) => BufferAttribute;
  array: Float32Array;
  count: number;
  needsUpdate: boolean;
}
export interface Geometry {
  attributes: { position: BufferAttribute; uv: BufferAttribute };
  boundingSphere: unknown;
  clone(): Geometry;
  setIndex(index: number[]): void;
  setAttribute?(name: string, attribute: BufferAttribute): void;
  /** What it was called before r110 */
  addAttribute?(name: string, attribute: BufferAttribute): void;
}
export interface Texture {
  needsUpdate: boolean;
  generateMipmaps: boolean;
  minFilter: number;
  colorSpace?: string;
}
export interface Material {
  isMeshBasicMaterial?: boolean;
  map: Texture;
  side: number;
  opacity: number;
  needsUpdate: boolean;
}
export interface Mesh {
  constructor: new (geometry: Geometry, material: Material) => Mesh;
  geometry: Geometry;
  material: Material;
  position: { set(x: number, y: number, z: number): void };
  scale: { set(x: number, y: number, z: number): void };
  quaternion: { set(x: number, y: number, z: number, w: number): void };
  visible: boolean;
  renderOrder: number;
  layers: Layers;
  frustumCulled: boolean;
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
  pause(): void;
  paused(): boolean;
  seeking(): boolean;
  readyState(): number;
  currentTime(): number;
  currentTime(seconds: number): void;
  duration(): number;
  playbackRate(): number;
  playbackRate(rate: number): void;
  muted(): boolean;
  muted(muted: boolean): void;
  /** From 0 to 1, whether or not it's muted */
  volume(): number;
  /** Stash's own plugins. Calling them again gives the same object */
  skipButtons?(): { onNext?: () => void; onPrevious?: () => void };
  vrMenu?(): VrMenu;
  hasStarted?(): boolean;
  vr?: () => Vr;
  usingPlugin?(name: string): boolean;
  on(event: string, listener: () => void): void;
  one(event: string, listener: () => void): void;
  src?(stream: Stream): void;
  currentSource?(): Partial<Stream>;
  /** Stash's menu of streams */
  sourceSelector?(): SourceSelector;
  isFullWindow?: boolean;
  docOrigOverflow?: string;
  enterFullWindow?(): void;
  requestFullscreen?(options?: FullscreenOptions): Promise<void> | undefined;
}

/** One of the ways that Stash can send a video */
export type Stream = {
  src: string;
  type?: string;
  label?: string;
  /** Whether it starts wherever it's asked to. Stash's player then asks again to go anywhere else, which changes `src` */
  offset?: boolean;
  duration?: number;
};
export interface SourceSelector {
  sources?: Stream[];
  /** Which is playing. If it fails, Stash tries the one after it */
  selectedIndex?: number;
  menu?: { setSelectedSource?(stream: Stream): void };
}

/** Stash's VR button and its menu */
export interface VrMenu {
  showButton?: boolean;
  /** Stash calls it for each scene, with whether it has the VR tag. Hiding it turns VR off */
  setShowButton(show: boolean): void;
}

/** What the display's showing, and which parts of it are each eye's */
export type Layer = { source: HTMLCanvasElement; leftBounds?: number[]; rightBounds?: number[] };

/** The Cardboard display, from cardboard-vr-display. One for the whole page, whatever players come and go */
export interface Display {
  isPresenting: boolean;
  layer_?: Layer | null;
  requestPresent?(layers: Layer[]): Promise<void>;
  /** Makes what draws the picture for the lenses, and the display's own buttons over it */
  beginPresent_?(): void;
  /** What bends the picture for the lenses, from points that it works out again whenever the phone or the headset changes */
  distorter_?: {
    computeMeshVertices_?(across: number, down: number, info: Display["deviceInfo_"]): Float32Array;
    updateDeviceInfo?(info: Display["deviceInfo_"]): void;
  } | null;
  cardboardUI_?: { gearVertexCount: number; onResize(): void } | null;
  /** Undoes what was done to start, apart from fullscreen */
  endPresent_?(): void;
  fireVRDisplayPresentChange_?(): void;
  /** Puts the canvas in what's to be made fullscreen. On iPhones it's left as it is */
  wrapForFullscreen?(canvas: HTMLCanvasElement): HTMLElement;
  /** How many pixels are drawn for each of the screen's, across and down. The second is a copy, for some of it */
  config?: { BUFFER_SCALE?: number; CARDBOARD_UI_DISABLED?: boolean };
  bufferScale_?: number;
  submitFrame(...args: unknown[]): void;
  exitPresent(): Promise<void>;
  poseSensor_?: { getOrientation(): ArrayLike<number> | null };
  deviceInfo_?: {
    constructor: { Viewers?: Record<string, Viewer> };
    getFieldOfViewLeftEye?(): Record<"leftDegrees" | "rightDegrees" | "upDegrees" | "downDegrees", number>;
    device?: { widthMeters: number; heightMeters: number; bevelMeters: number };
    viewer?: Viewer;
    /** What the lenses do, as how far out things look for how far out they are on the screen */
    distortion?: { distort(radius: number): number };
  };
  /** What it knows about phones' screens. An online list may replace its own later on, which calculates again */
  dpdb_?: { calcDeviceParams_(): ScreenParams | null; recalculateDeviceParams_(): void };
  onViewerChanged_?(viewer: Viewer): void;
}

/** A headset's lenses */
export interface Viewer {
  constructor: new (params: Viewer) => Viewer;
  id: string;
  label: string;
  /** In metres */
  interLensDistance: number;
  /** From the lenses' middles down to the tray the phone sits on, and from the lenses to the screen */
  baselineLensDistance: number;
  screenLensDistance: number;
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
  // The VR library adds this to browsers without it, which includes every phone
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
