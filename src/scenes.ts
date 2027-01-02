import { type RatingSystem, readSystem } from "./rating.ts";
import { graphql } from "./settings.ts";

/** What Stash knows about a scene */
export type SceneInfo = {
  id: string;
  title?: string;
  /** From 0 to 100 */
  rating100?: number | null;
  files: {
    basename: string;
    width: number;
    height: number;
    video_codec?: string;
    frame_rate?: number;
    /** What type of file it is, such as "matroska" */
    format?: string;
    /** In bytes */
    size?: number;
  }[];
  tags?: { name: string }[];
  paths: { sprite?: string; vtt?: string };
  scene_markers: { seconds: number; title: string; primary_tag?: { name: string }; screenshot?: string }[];
};

/** A picture with small frames from all through the video, which Stash shows over the progress bar */
export type SpriteSheet = {
  image: HTMLImageElement;
  frames: { from: number; x: number; y: number; width: number; height: number }[];
};

/** Which of Stash's scenes a stream's address is for */
export const sceneIn = (src: string): string | undefined => /\/scene\/(\d+)\/stream/.exec(src)?.[1];

/** Which of Stash's scenes the player's video is */
export const sceneOf = (video: HTMLVideoElement): string | undefined => sceneIn(video.currentSrc || video.src);

export async function loadScene(id: string): Promise<SceneInfo | undefined> {
  const query = `query ($id: ID!) {
    findScene(id: $id) {
      id title rating100 tags { name } paths { sprite vtt }
      files { basename width height video_codec frame_rate format size }
      scene_markers { seconds title screenshot primary_tag { name } }
    }
  }`;
  return (await graphql<{ findScene?: SceneInfo }>(query, { id })).findScene;
}

/** Stash can give addresses at another host than the page's, whose pictures the page isn't allowed to read */
export function here(address: string): URL {
  const { pathname, search } = new URL(address, document.baseURI);
  return new URL(pathname + search, location.origin);
}

const seconds = (time: string) => time.split(":").reduce((total, part) => total * 60 + Number(part), 0);

export function parseSprites(vtt: string): SpriteSheet["frames"] {
  const cues = vtt.matchAll(/([\d:.]+) --> [\d:.]+[^\n]*\n[^\n]*xywh=(\d+),(\d+),(\d+),(\d+)/g);
  return [...cues].map(([, from = "", x, y, width, height]) => ({
    from: seconds(from),
    x: Number(x),
    y: Number(y),
    width: Number(width),
    height: Number(height),
  }));
}

/** Undefined if they haven't been generated */
export async function loadSprites({ paths: { sprite, vtt } }: SceneInfo): Promise<SpriteSheet | undefined> {
  if (!sprite || !vtt) return undefined;
  try {
    const image = new Image();
    // Straight from Stash, as its security policy refuses pictures made from data that's been fetched
    image.src = here(sprite).href;
    const [layout] = await Promise.all([fetch(here(vtt)), image.decode()]);
    return layout.ok ? { image, frames: parseSprites(await layout.text()) } : undefined;
  } catch {
    return undefined;
  }
}

export async function loadRatingSystem(): Promise<RatingSystem> {
  type Setting = { configuration: { ui?: object } };
  return readSystem((await graphql<Setting>("{ configuration { ui } }")).configuration.ui);
}

export async function saveRating(id: string, rating: number | undefined): Promise<void> {
  const query = "mutation ($input: SceneUpdateInput!) { sceneUpdate(input: $input) { id } }";
  await graphql(query, { input: { id, rating100: rating ?? null } });
}
