import type { SceneInfo } from "./scenes.ts";
import type { Stream } from "./vr-internals.ts";

type File = SceneInfo["files"][number];

/** How many lines there are in each size that Stash converts to */
const LINES: Record<string, number> = { FOUR_K: 2160, FULL_HD: 1080, STANDARD_HD: 720, STANDARD: 480, LOW: 240 };
/** Sharper than this takes most servers long, and it's only for getting past what's stuck */
const MOST_LINES = 1080;
/** What an old server was timed with. Others, such as AV1, can take it much longer. See docs/vr-internals.md */
const TIMED = ["h264", "hevc"];
/** In millions of pixels a second. That server took too long to start, or too varied a time, with any more than this */
const MOST_TO_READ = 130;
/** How much of its time that server needed for each million pixels a second that it read, and that it wrote */
const TO_READ = 0.0023;
const TO_WRITE = 0.007;
/** With any less to spare it can't be counted on to keep up */
const MOST_OF_ITS_TIME = 0.7;

/** Without knowing the original's size, it may be too big */
function linesOf({ src }: Stream, file: File | undefined): number {
  const size = new URL(src, location.href).searchParams.get("resolution") ?? "";
  return LINES[size] ?? (size === "ORIGINAL" && file ? Math.min(file.width, file.height) : Infinity);
}
const endsWith = ({ src }: Stream, end: string): boolean => new URL(src, location.href).pathname.endsWith(end);

/** Whether it's the file as it is */
export const isOriginal = (stream: Stream): boolean => endsWith(stream, "/stream");

/** Whether it's one that Stash makes from the file, such as `stream.mp4`. Anything that isn't Stash's counts as a file */
export const isConverted = ({ src }: Stream): boolean => /\/stream\.\w+$/.test(new URL(src, location.href).pathname);

/** Stash only copies what's in H.264 and no bigger than was asked for, and the browser would be no better off */
const isCopied = ({ src }: Stream, { video_codec: codec, width, height }: File, lines: number): boolean =>
  codec === "h264" && (src.includes("resolution=ORIGINAL") || Math.max(width, height) <= lines);

/** Whether even an old server could be counted on to start soon and then keep up */
function isSureToBeQuick({ video_codec: codec, frame_rate: rate, width, height }: File, lines: number): boolean {
  if (!codec || !rate || !TIMED.includes(codec)) return false;
  const toRead = (width * height * rate) / 1e6;
  const scale = Math.min(1, lines / Math.min(width, height));
  return toRead <= MOST_TO_READ && toRead * TO_READ + toRead * scale ** 2 * TO_WRITE <= MOST_OF_ITS_TIME;
}

/**
 * Which of Stash's converted streams to go on with if the browser's slow to get to part of the original. It's the
 * sharpest that's sure to be quick, if there is one, or else one to ask about first
 */
export function lighterStream(
  streams: readonly Stream[],
  file: File | undefined,
): { stream: Stream; isQuick: boolean } | undefined {
  const sharpestFirst = streams
    .map((stream) => ({ stream, lines: linesOf(stream, file) }))
    .filter(({ stream, lines }) => lines <= MOST_LINES && !(file && isCopied(stream, file, lines)))
    .sort((a, b) => b.lines - a.lines);
  const files = sharpestFirst.filter(({ stream }) => endsWith(stream, "/stream.mp4"));
  const quick = file && files.find(({ stream, lines }) => stream.offset && isSureToBeQuick(file, lines));
  if (quick) return { stream: quick.stream, isQuick: true };
  // Stash leaves the first kind out in Safari
  const other = files[0] ?? sharpestFirst.find(({ stream }) => endsWith(stream, "/stream.m3u8"));
  return other && { stream: other.stream, isQuick: false };
}
