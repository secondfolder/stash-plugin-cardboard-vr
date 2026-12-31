import { loadScene, loadSprites, type SpriteSheet, sceneOf } from "./scenes.ts";
import { compareHalves, guessKind, type Likeness, type Picture, type Screening } from "./vr-kind.ts";

/** Fewer than this many usable frames, and one odd one could decide it */
const ENOUGH_FRAMES = 3;
const SAMPLE_WIDTH = 160;
const SAMPLE_EVERY_MS = 300;
const SAMPLE_FOR_MS = 4000;

function readPicture(source: CanvasImageSource, width: number, height: number): Picture {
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

/** Frames of the video as it plays */
async function framesFromVideo(video: HTMLVideoElement): Promise<Likeness[]> {
  const frames: Likeness[] = [];
  const giveUpAt = Date.now() + SAMPLE_FOR_MS;
  while (frames.length < ENOUGH_FRAMES && Date.now() < giveUpAt) {
    if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth) {
      const height = Math.round((SAMPLE_WIDTH * video.videoHeight) / video.videoWidth);
      const frame = compareHalves(readPicture(video, SAMPLE_WIDTH, height), 0, 0, SAMPLE_WIDTH, height);
      if (frame) frames.push(frame);
    }
    await new Promise((resolve) => setTimeout(resolve, SAMPLE_EVERY_MS));
  }
  return frames;
}

/** Works out how to show the player's video. Undefined if it can't tell */
export async function detectKind(video: HTMLVideoElement, tagged: boolean): Promise<Screening | undefined> {
  const id = sceneOf(video);
  const scene = id ? await loadScene(id) : undefined;
  const sheet = scene && (await loadSprites(scene));

  let frames = sheet ? framesFromSheet(sheet) : [];
  if (frames.length < ENOUGH_FRAMES) frames = await framesFromVideo(video);
  // Stash plays a scene's first file
  const file = scene?.files[0];
  const about = {
    name: file?.basename ?? "",
    width: file?.width ?? video.videoWidth,
    height: file?.height ?? video.videoHeight,
  };
  return guessKind(frames, about, tagged);
}
