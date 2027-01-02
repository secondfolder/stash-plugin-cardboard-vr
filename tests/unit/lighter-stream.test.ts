import { expect, it } from "vitest";
import { isConverted, lighterStream } from "../../src/lighter-stream.ts";

const SIZES = ["ORIGINAL", "FOUR_K", "FULL_HD", "STANDARD_HD", "STANDARD", "LOW"];
const as = (kind: string, sizes = SIZES) =>
  sizes.map((size) => ({ src: `http://x/scene/1/${kind}?resolution=${size}`, offset: kind !== "stream.m3u8" }));
const STREAMS = [{ src: "http://x/scene/1/stream" }, ...as("stream.mp4"), ...as("stream.webm"), ...as("stream.m3u8")];

const file = (video_codec: string, width: number, height: number, frame_rate: number) => ({
  ...{ basename: "", video_codec, width, height, frame_rate },
});
const chosen = (...of: Parameters<typeof file>) => {
  const { stream, isQuick } = lighterStream(STREAMS, file(...of)) ?? {};
  return [new URL(stream?.src ?? "").searchParams.get("resolution"), isQuick];
};

// How long an old server with no graphics chip took to start, and how fast it then went, for what it's sure of
it.each([
  ["h264", 1920, 1080, 30, "FULL_HD"], // 7.2 s, 1.45 times
  ["hevc", 2560, 1440, 30, "FULL_HD"], // 7.8 s, 1.45 times
  ["hevc", 1920, 1080, 60, "STANDARD_HD"], // 3 to 6 s, 1.6 to 1.9 times. At 1080p it was 0.95 times
  ["h264", 1920, 1080, 60, "STANDARD_HD"], // 4 s, 1.6 to 2.1 times
] as const)("is sure of %s at %i × %i, %i fps", (codec, width, height, rate, size) => {
  expect(chosen(codec, width, height, rate)).toEqual([size, true]);
});

it.each([
  ["hevc", 3840, 1920, 60], // 11 s at 720p, and 0.9 to 1.3 times even at 480p
  ["hevc", 3840, 2160, 24], // 12 s at 720p
  ["av1", 3840, 2160, 24], // Over 13 s at 720p
  ["av1", 1280, 720, 30],
  ["hevc", 7680, 3840, 60],
] as const)("asks first about %s at %i × %i, %i fps", (codec, width, height, rate) => {
  expect(chosen(codec, width, height, rate)).toEqual(["FULL_HD", false]);
});

it("asks first if it doesn't know what the video is", () => {
  expect(lighterStream(STREAMS, undefined)).toEqual({ stream: STREAMS[3], isQuick: false });
});

it("leaves out sizes that Stash would only copy the video for", () => {
  expect(chosen("h264", 1000, 720, 30)).toEqual(["STANDARD_HD", true]);
  expect(chosen("hevc", 1000, 720, 30)).toEqual(["FULL_HD", true]);
});

it("keeps the original size if that's the sharpest there is, unless it's in H.264", () => {
  const between = [{ src: "http://x/scene/1/stream" }, ...as("stream.mp4", ["ORIGINAL", "STANDARD", "LOW"])];
  const size = (codec: string) => lighterStream(between, file(codec, 1280, 640, 30))?.stream.src.split("=")[1];
  expect([size("hevc"), size("h264")]).toEqual(["ORIGINAL", "STANDARD"]);
});

it("uses what Safari has, and nothing if there's nothing", () => {
  const safari = [{ src: "http://x/scene/1/stream" }, ...as("stream.m3u8")];
  const { stream, isQuick } = lighterStream(safari, file("hevc", 2560, 1440, 30)) ?? {};
  expect([stream?.src, isQuick]).toEqual(["http://x/scene/1/stream.m3u8?resolution=FULL_HD", false]);
  expect(lighterStream(STREAMS.slice(0, 1), file("hevc", 1920, 1080, 30))).toBeUndefined();
});

it("only takes what Stash makes for converted", () => {
  const are = ["/scene/1/stream.mp4?start=5", "/scene/1/stream.m3u8", "/scene/1/stream?apikey=x", "/pattern.webm"];
  expect(are.map((src) => isConverted({ src }))).toEqual([true, true, false, false]);
});
