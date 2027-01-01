import type { Preview } from "./menu.ts";
import { DEGREES } from "./quaternion.ts";
import { formOf } from "./shapes.ts";
import { eyesOf, partsOf, type Screening } from "./vr-kind.ts";

/** How big each picture is */
export const WIDTH = 320;
export const HEIGHT = 184;
/** How much of the view is in it, from one side to the other. It's about what a headset shows */
const WIDE = 100;
/** Small enough to be quick to read, and big enough for its middle to still be clear */
const SOURCE_WIDTH = 960;
/** Reading the video can hold it up */
const LOOK_EVERY_MS = 2000;
/** What's outside the video. Opaque black, as the bytes of a pixel */
const OUTSIDE = 0xff000000;

/** Which of the source's pixels each of the picture's comes from, or -1 if it's outside the video */
export function pixelsFor(screening: Screening, source: { width: number; height: number }, aspect: number): Int32Array {
  const { find } = formOf(screening, aspect);
  // The left eye's, which starts at the top left
  const { part } = eyesOf(partsOf(screening).layout);
  const scale = Math.tan((WIDE / 2) * DEGREES) / (WIDTH / 2);
  const from = new Int32Array(WIDTH * HEIGHT);
  for (let i = 0; i < from.length; i++) {
    const [column, row] = [i % WIDTH, Math.floor(i / WIDTH)];
    const x = (column - WIDTH / 2 + 0.5) * scale;
    const [across, up] = find([x, (HEIGHT / 2 - row - 0.5) * scale, -1]);
    if (Math.abs(across) >= 0.5 || Math.abs(up) >= 0.5) {
      from[i] = -1;
      continue;
    }
    const u = Math.floor((across + 0.5) * part.x * source.width);
    const v = Math.floor((0.5 - up) * part.y * source.height);
    from[i] = v * source.width + u;
  }
  return from;
}

/** What the frame that's playing looks like as each type of video */
export class Previews {
  private source?: { canvas: HTMLCanvasElement; pixels: Uint32Array };
  private readonly pictures = new Map<Screening, HTMLCanvasElement>();
  /** They take longer to work out than to use, and are the same for every frame */
  private readonly places = new Map<Screening, Int32Array>();
  private lookedAt = -Infinity;
  private seen = "";
  /** Goes up each time there's another frame */
  version = 0;

  /** Call for every frame in which they're showing */
  frame(video: HTMLVideoElement | null, now: number): void {
    if (!video || now - this.lookedAt < LOOK_EVERY_MS) return;
    const { videoWidth, videoHeight } = video;
    if (!videoWidth || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
    const seen = `${video.currentSrc} ${video.currentTime}`;
    this.lookedAt = now;
    if (seen === this.seen) return;
    this.seen = seen;
    const width = Math.min(SOURCE_WIDTH, videoWidth);
    const height = Math.round((width * videoHeight) / videoWidth);
    const canvas = this.source?.canvas ?? document.createElement("canvas");
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      this.places.clear();
    }
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return;
    context.drawImage(video, 0, 0, width, height);
    this.source = { canvas, pixels: new Uint32Array(context.getImageData(0, 0, width, height).data.buffer) };
    this.pictures.clear();
    this.version++;
  }

  /** Undefined until there's a frame */
  get(preview: Preview): HTMLCanvasElement | undefined {
    const { source } = this;
    if (!source || preview === "original") return source?.canvas;
    const before = this.pictures.get(preview);
    if (before) return before;
    const { width, height } = source.canvas;
    const places = this.places.get(preview) ?? pixelsFor(preview, { width, height }, width / height);
    this.places.set(preview, places);
    const canvas = document.createElement("canvas");
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const context = canvas.getContext("2d");
    if (!context) return undefined;
    const image = context.createImageData(WIDTH, HEIGHT);
    const pixels = new Uint32Array(image.data.buffer);
    for (let i = 0; i < pixels.length; i++) {
      const place = places[i] ?? -1;
      pixels[i] = place < 0 ? OUTSIDE : (source.pixels[place] ?? OUTSIDE);
    }
    context.putImageData(image, 0, 0);
    this.pictures.set(preview, canvas);
    return canvas;
  }

  /** They're big, and only wanted while they're showing */
  clear(): void {
    this.source = undefined;
    this.pictures.clear();
    this.places.clear();
    this.lookedAt = -Infinity;
    this.seen = "";
  }
}
