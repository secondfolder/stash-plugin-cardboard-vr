import { here, type SceneInfo } from "./scenes.ts";

type File = SceneInfo["files"][number];

/**
 * What browsers call the types of file that Stash tells apart. It takes QuickTime's for MP4, and there's no need to ask
 * about that
 */
const TYPES: Record<string, string> = {
  matroska: "video/x-matroska",
  webm: "video/webm",
  avi: "video/x-msvideo",
  wmv: "video/x-ms-wmv",
  flv: "video/x-flv",
  mpegts: "video/mp2t",
};

/** Whether the browser says it can't play that type of file. It may still turn out not to if this is false */
function isRefused({ format }: File): boolean {
  const type = TYPES[format ?? ""];
  return !!type && document.createElement("video").canPlayType(type) === "";
}

/** How big what's at an address is, in bytes, without loading it */
async function sizeAt(src: string): Promise<number | undefined> {
  const stop = new AbortController();
  try {
    const { headers } = await fetch(here(src), {
      headers: { Range: "bytes=0-0" },
      // Or it could wait for the player's own request for the same file to end
      cache: "no-store",
      signal: stop.signal,
    });
    return Number(/\/(\d+)$/.exec(headers.get("Content-Range") ?? "")?.[1]) || undefined;
  } catch {
    return undefined;
  } finally {
    // In case it's sending everything
    stop.abort();
  }
}

/**
 * Whether the browser can't play what Stash sends as the original
 *
 * @param src The original's address. If Stash has already converted the whole file, it sends that from there instead
 */
export async function isUnplayable(file: File, src: string): Promise<boolean> {
  if (!file.size || !isRefused(file)) return false;
  return (await sizeAt(src)) === file.size;
}
