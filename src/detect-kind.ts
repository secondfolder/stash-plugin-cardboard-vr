import { doNothing } from "./do-nothing.ts";
import { loadScene, loadSprites, type SceneInfo, type SpriteSheet, sceneOf } from "./scenes.ts";
import { warnOnce } from "./vr-internals.ts";
import { compareHalves, guessKind, type Likeness, likelyKind, type Picture, type Screening } from "./vr-kind.ts";

/** Fewer than this many usable frames, and one odd one could decide it */
const ENOUGH_FRAMES = 3;
const SAMPLE_WIDTH = 160;
const SAMPLE_EVERY_MS = 300;
/** Long enough to get past most titles that fade in */
const SAMPLE_FOR_MS = 6000;
/** Sprites this slow may never come */
const SPRITES_MS = 15_000;

const wait = (ms: number) => new Promise<undefined>((resolve) => setTimeout(resolve, ms));

export function readPicture(source: CanvasImageSource, width: number, height: number): Picture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("There's no canvas to read the video with");
  context.drawImage(source, 0, 0, width, height);
  const { data } = context.getImageData(0, 0, width, height);
  const pixels = new Uint8Array(width * height);
  for (let i = 0; i < pixels.length; i++) {
    pixels[i] = 0.299 * (data[i * 4] ?? 0) + 0.587 * (data[i * 4 + 1] ?? 0) + 0.114 * (data[i * 4 + 2] ?? 0);
  }
  return { pixels, width, height };
}

function framesFromSheet({ image, frames }: SpriteSheet): Likeness[] {
  const sheet = readPicture(image, image.naturalWidth, image.naturalHeight);
  return frames.flatMap(({ x, y, width, height }) => compareHalves(sheet, x, y, width, height) ?? []);
}

/**
 * Works out how to show one scene's video. What Stash knows about it loads straight away, so that there may already be
 * an answer by the time it's wanted. The video's own frames are only looked at once it's playing.
 */
export class KindDetector {
  /** Undefined for a video that isn't one of Stash's scenes */
  readonly scene: string | undefined;
  private info?: SceneInfo;
  private fromSprites: Likeness[] = [];
  private fromVideo: Likeness[] = [];
  private readonly loaded: Promise<void>;
  private finished?: Promise<Screening | undefined>;
  /** Whether everything there is to go by has been looked at */
  done = false;

  /** @param isTagged Whether Stash has it down as VR, which it may not have said yet */
  constructor(
    private readonly video: HTMLVideoElement,
    private readonly isTagged: () => boolean,
  ) {
    this.scene = sceneOf(video);
    this.loaded = this.load().catch(doNothing);
  }

  private async load(): Promise<void> {
    if (!this.scene) return;
    this.info = await loadScene(this.scene);
    const sheet = this.info && (await loadSprites(this.info));
    if (sheet) this.fromSprites = framesFromSheet(sheet);
  }

  private get stillPlaying(): boolean {
    return sceneOf(this.video) === this.scene;
  }

  private get about() {
    // Stash plays a scene's first file
    const file = this.info?.files[0];
    return {
      name: file?.basename ?? "",
      width: file?.width ?? this.video.videoWidth,
      height: file?.height ?? this.video.videoHeight,
    };
  }

  private get frames(): Likeness[] {
    return this.fromSprites.length >= ENOUGH_FRAMES ? this.fromSprites : [...this.fromSprites, ...this.fromVideo];
  }

  /** The best there is to say so far */
  guess(): Screening {
    return guessKind(this.frames, this.about, this.isTagged()) ?? likelyKind(this.about);
  }

  /** The best there is to say within so long */
  async guessWithin(ms: number): Promise<Screening> {
    await Promise.race([this.finish(), wait(ms)]);
    return this.guess();
  }

  /** The answer, once everything's been looked at. Undefined if it can't tell */
  finish(): Promise<Screening | undefined> {
    this.finished ??= this.lookAtAll().finally(() => {
      this.done = true;
    });
    return this.finished;
  }

  private async lookAtAll(): Promise<Screening | undefined> {
    let loading = true;
    const watched = this.watchVideo(() => loading);
    await Promise.race([this.loaded, wait(SPRITES_MS)]);
    loading = false;
    if (this.fromSprites.length < ENOUGH_FRAMES) await watched;
    return guessKind(this.frames, this.about, this.isTagged());
  }

  /** Takes frames of the video as it plays, until there are enough, or it's taken too long and there's nothing else to wait for */
  private async watchVideo(moreToCome: () => boolean): Promise<void> {
    const giveUpAt = Date.now() + SAMPLE_FOR_MS;
    while (this.fromVideo.length < ENOUGH_FRAMES && this.stillPlaying) {
      if (Date.now() > giveUpAt && !moreToCome()) return;
      let waiting: boolean;
      try {
        waiting = !this.sample();
      } catch (error) {
        // There's still what Stash knows to go by
        return warnOnce(`Couldn't look at the video: ${error}`);
      }
      // The first one matters most, to start with the right kind
      await wait(waiting && !this.fromVideo.length ? 30 : SAMPLE_EVERY_MS);
      if (this.fromSprites.length >= ENOUGH_FRAMES) return;
    }
  }

  /** @returns Whether the video had a frame to look at */
  private sample(): boolean {
    const { video } = this;
    if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !video.videoWidth) return false;
    const height = Math.round((SAMPLE_WIDTH * video.videoHeight) / video.videoWidth);
    const frame = compareHalves(readPicture(video, SAMPLE_WIDTH, height), 0, 0, SAMPLE_WIDTH, height);
    if (frame) this.fromVideo.push(frame);
    return true;
  }
}
