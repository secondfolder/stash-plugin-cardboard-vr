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
/** What's asked about first may well be on a server that's twice as fast */
const MOST_LIKELY = 2 * MOST_OF_ITS_TIME;
/** Any less sharp isn't worth watching in VR */
const FEWEST_LINES = 480;
/** For when nothing's known about the video */
const USUAL_LINES = 720;
/** How much of what the server's been seen to manage to go by, as that varies */
const SPARE = 0.85;

/** Without knowing the original's size, it may be too big */
function linesOf({ src }: Stream, file: File | undefined): number {
  const size = new URL(src, location.href).searchParams.get("resolution") ?? "";
  return LINES[size] ?? (size === "ORIGINAL" && file ? Math.min(file.width, file.height) : Infinity);
}
const endsWith = ({ src }: Stream, end: string): boolean => new URL(src, location.href).pathname.endsWith(end);

/** Which size and kind of stream it is, whatever part of the video it starts from */
export function sizeIn(src: string): string {
  const { pathname, searchParams } = new URL(src, location.href);
  return `${pathname} ${searchParams.get("resolution")}`;
}

/** Whether it's the file as it is */
export const isOriginal = (stream: Stream): boolean => endsWith(stream, "/stream");

/** Whether it's one that Stash makes from the file, such as `stream.mp4`. Anything that isn't Stash's counts as a file */
export const isConverted = ({ src }: Stream): boolean => /\/stream\.\w+$/.test(new URL(src, location.href).pathname);

/** Stash only copies what's in H.264 and no bigger than was asked for, and the browser would be no better off */
const isCopied = ({ src }: Stream, { video_codec: codec, width, height }: File, lines: number): boolean =>
  codec === "h264" && (src.includes("resolution=ORIGINAL") || Math.max(width, height) <= lines);

const toRead = ({ frame_rate: rate, width, height }: File): number => (width * height * (rate || 30)) / 1e6;

/** How much of its time the old server would need to keep up. Over 1, and it couldn't */
function shareOf(file: File, lines: number): number {
  const scale = Math.min(1, lines / Math.min(file.width, file.height));
  return toRead(file) * (TO_READ + scale ** 2 * TO_WRITE);
}

/** Whether even an old server could be counted on to start soon and then keep up */
function isSureToBeQuick(file: File, lines: number): boolean {
  if (!file.video_codec || !file.frame_rate || !TIMED.includes(file.video_codec)) return false;
  return toRead(file) <= MOST_TO_READ && shareOf(file, lines) <= MOST_OF_ITS_TIME;
}

/** Those that Stash would convert, and not only copy, in one way of sending them */
function convertedTo(streams: readonly Stream[], file: File | undefined, end: string) {
  return streams
    .map((stream) => ({ stream, lines: linesOf(stream, file) }))
    .filter(({ stream, lines }) => lines <= MOST_LINES && endsWith(stream, end))
    .filter(({ stream, lines }) => !(file && isCopied(stream, file, lines)))
    .sort((a, b) => b.lines - a.lines);
}

/** What there is to call a stream's size, such as "720p" */
export function sizeOf(stream: Stream, file: File | undefined): string | undefined {
  const lines = linesOf(stream, file);
  return Number.isFinite(lines) ? `${lines}p` : undefined;
}

/** How much a server manages, in old servers' worth, going by how fast it converted to this stream */
export const managedWith = (stream: Stream, file: File, speed: number): number =>
  speed * shareOf(file, linesOf(stream, file));

/** The sharpest that there's a fair chance of the server keeping up with */
function likeliest(
  sharpestFirst: ReturnType<typeof convertedTo>,
  file: File | undefined,
  managed: number | undefined,
): Stream | undefined {
  const worthIt = sharpestFirst.filter(({ lines }) => lines >= FEWEST_LINES);
  // It's been tried, so there's no use in asking about what it wouldn't keep up with
  if (file && managed !== undefined)
    return worthIt.find(({ lines }) => shareOf(file, lines) <= managed * SPARE)?.stream;
  const isLikely = (lines: number) => (file ? shareOf(file, lines) <= MOST_LIKELY : lines <= USUAL_LINES);
  return (worthIt.find(({ lines }) => isLikely(lines)) ?? worthIt.at(-1) ?? sharpestFirst[0])?.stream;
}

/**
 * Which of Stash's converted streams to go on with if the browser's slow to get to part of the original. It's the
 * sharpest that's sure to be quick, if there is one, or else one to ask about first
 *
 * @param managed What the server's managed before, from `managedWith`, if that was too little for what it was asked
 */
export function lighterStream(
  streams: readonly Stream[],
  file: File | undefined,
  managed?: number,
): { stream: Stream; isQuick: boolean } | undefined {
  const files = convertedTo(streams, file, "/stream.mp4");
  const isManaged = (lines: number) => !file || managed === undefined || shareOf(file, lines) <= managed * SPARE;
  const quick =
    file && files.find(({ stream, lines }) => stream.offset && isSureToBeQuick(file, lines) && isManaged(lines));
  if (quick) return { stream: quick.stream, isQuick: true };
  // Stash leaves the first kind out in Safari
  const likely = likeliest(files.length ? files : convertedTo(streams, file, "/stream.m3u8"), file, managed);
  return likely && { stream: likely, isQuick: false };
}

/** Whether Stash would only put the video in another type of file, which takes the server next to nothing */
export const isOnlyMoved = (stream: Stream, file: File): boolean =>
  endsWith(stream, "/stream.mp4") && isCopied(stream, file, linesOf(stream, file));

/**
 * Which of Stash's streams to play if the browser can't play the original's type of file. Then there's nothing to ask
 * about, as the original would never play
 *
 * @param managed As for `lighterStream`
 */
export function playableStream(streams: readonly Stream[], file: File, managed?: number): Stream | undefined {
  return streams.find((stream) => isOnlyMoved(stream, file)) ?? lighterStream(streams, file, managed)?.stream;
}

/**
 * What to go on with if the server can't keep up with converting to this one, going by how fast it was
 *
 * @param speed How fast it was converted, where 1 is as fast as it plays
 * @returns Undefined if there's nothing it would keep up with
 */
export function slowerServerStream(
  streams: readonly Stream[],
  file: File | undefined,
  now: Stream,
  speed: number,
): Stream | undefined {
  const lines = linesOf(now, file);
  const end = new URL(now.src, location.href).pathname.replace(/.*(?=\/)/, "");
  const lower = convertedTo(streams, file, end).filter((each) => each.lines < lines && each.lines >= FEWEST_LINES);
  return lower.find((each) => !file || shareOf(file, each.lines) <= managedWith(now, file, speed) * SPARE)?.stream;
}

/** One of the ways to play the video. Without a size it's the original's */
export type Quality = { stream: Stream; isConverted: boolean; size?: string; isNow: boolean };

/**
 * What there is to choose from: the file as it is, and each size that Stash converts to, sharpest first. Stash has those
 * in several formats, so it's only the one that's playing, or else the one this would choose
 */
export function qualitiesOf(streams: readonly Stream[], now: string | undefined): Quality[] {
  const ends = ["/stream.mp4", "/stream.m3u8"];
  if (now && isConverted({ src: now })) ends.unshift(new URL(now, location.href).pathname.replace(/.*(?=\/)/, ""));
  const end = ends.find((each) => streams.some((stream) => endsWith(stream, each)));
  const as = (stream: Stream): Quality => {
    const lines = linesOf(stream, undefined);
    return {
      ...{ stream, isConverted: isConverted(stream), isNow: !!now && sizeIn(now) === sizeIn(stream.src) },
      size: Number.isFinite(lines) ? `${lines}p` : undefined,
    };
  };
  const converted = end ? streams.filter((stream) => endsWith(stream, end)) : [];
  return [
    ...streams.filter(isOriginal),
    ...converted.sort((a, b) => linesOf(b, undefined) - linesOf(a, undefined)),
  ].map(as);
}
