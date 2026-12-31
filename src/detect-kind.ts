import { graphql } from "./settings.ts";
import { compareHalves, guessKind, type Kind, type Likeness, type Picture } from "./vr-kind.ts";

/** Fewer than this many usable frames, and one odd one could decide it */
const ENOUGH_FRAMES = 3;
const SAMPLE_WIDTH = 160;
const SAMPLE_EVERY_MS = 300;
const SAMPLE_FOR_MS = 4000;

type Scene = {
  files: { basename: string; width: number; height: number }[];
  paths: { sprite?: string; vtt?: string };
};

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

/** Stash can give addresses at another host than the page's, whose pictures the page isn't allowed to read */
function here(address: string): URL {
  const { pathname, search } = new URL(address, document.baseURI);
  return new URL(pathname + search, location.origin);
}

/** The small frames from all through the video that Stash shows over the progress bar, if they've been generated */
async function framesFromSprite({ sprite, vtt }: Scene["paths"]): Promise<Likeness[]> {
  if (!sprite || !vtt) return [];
  const [layout, picture] = await Promise.all([fetch(here(vtt)), fetch(here(sprite))]);
  if (!layout.ok || !picture.ok) return [];
  const image = new Image();
  const address = URL.createObjectURL(await picture.blob());
  try {
    image.src = address;
    await image.decode();
    const sheet = readPicture(image, image.naturalWidth, image.naturalHeight);
    const places = (await layout.text()).matchAll(/xywh=(\d+),(\d+),(\d+),(\d+)/g);
    return [...places].flatMap(
      ([, x, y, w, h]) => compareHalves(sheet, Number(x), Number(y), Number(w), Number(h)) ?? [],
    );
  } finally {
    URL.revokeObjectURL(address);
  }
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

/** Which of Stash's scenes the player's video is */
export const sceneOf = (video: HTMLVideoElement): string | undefined =>
  /\/scene\/(\d+)\/stream/.exec(video.currentSrc || video.src)?.[1];

/** Works out what kind of VR the player's video is. Undefined if it can't tell */
export async function detectKind(video: HTMLVideoElement): Promise<Kind | undefined> {
  const id = sceneOf(video);
  const query = "query ($id: ID!) { findScene(id: $id) { files { basename width height } paths { sprite vtt } } }";
  const scene = id ? (await graphql<{ findScene?: Scene }>(query, { id })).findScene : undefined;

  let frames = await framesFromSprite(scene?.paths ?? {}).catch(() => []);
  if (frames.length < ENOUGH_FRAMES) frames = await framesFromVideo(video);
  // Stash plays a scene's first file
  const file = scene?.files[0];
  return guessKind(frames, {
    name: file?.basename ?? "",
    width: file?.width ?? video.videoWidth,
    height: file?.height ?? video.videoHeight,
  });
}
