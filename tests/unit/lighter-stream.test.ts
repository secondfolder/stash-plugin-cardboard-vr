import { expect, it } from "vitest";
import {
  isConverted,
  lighterStream,
  playableStream,
  qualitiesOf,
  slowerServerStream,
} from "../../src/lighter-stream.ts";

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
  ["hevc", 3840, 1920, 60, "STANDARD"], // 0.9 to 1.3 times. At 1080p it never caught up
  ["hevc", 3840, 2160, 24, "FULL_HD"], // 12 s at 720p
  ["av1", 3840, 2160, 24, "FULL_HD"], // Over 13 s at 720p
  ["av1", 1280, 720, 30, "FULL_HD"],
  ["hevc", 7680, 3840, 60, "STANDARD"],
] as const)("asks first about %s at %i × %i, %i fps", (codec, width, height, rate, size) => {
  expect(chosen(codec, width, height, rate)).toEqual([size, false]);
});

it("asks first if it doesn't know what the video is", () => {
  expect(lighterStream(STREAMS, undefined)).toEqual({ stream: STREAMS[4], isQuick: false });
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

it("has the video only moved to another type of file if that's all it needs, and otherwise converted", () => {
  const size = (streams: typeof STREAMS, codec: string, width: number, height: number) =>
    playableStream(streams, file(codec, width, height, 30))?.src.replace("http://x/scene/1/", "");
  expect(size(STREAMS, "h264", 7680, 3840)).toBe("stream.mp4?resolution=ORIGINAL");
  expect(size(STREAMS, "hevc", 2560, 1440)).toBe("stream.mp4?resolution=FULL_HD");
  expect(size(STREAMS, "wmv3", 7680, 3840)).toBe("stream.mp4?resolution=STANDARD");
  // Stash always converts for that
  const safari = [{ src: "http://x/scene/1/stream" }, ...as("stream.m3u8")];
  expect(size(safari, "h264", 7680, 3840)).toBe("stream.m3u8?resolution=STANDARD");
  expect(size(STREAMS.slice(0, 1), "hevc", 1920, 1080)).toBeUndefined();
});

it("only takes what Stash makes for converted", () => {
  const are = ["/scene/1/stream.mp4?start=5", "/scene/1/stream.m3u8", "/scene/1/stream?apikey=x", "/pattern.webm"];
  expect(are.map((src) => isConverted({ src }))).toEqual([true, true, false, false]);
});

it("goes by how fast the server was for what it would keep up with", () => {
  const big = file("hevc", 3840, 1920, 60);
  const from = (size: string, speed: number, of: typeof big | undefined = big) => {
    const now = STREAMS.find(({ src }) => src.endsWith(`stream.mp4?resolution=${size}`));
    return now && slowerServerStream(STREAMS, of, now, speed)?.src.split("=")[1];
  };
  expect([0.9, 0.75, 0.5].map((speed) => from("FULL_HD", speed))).toEqual(["STANDARD_HD", "STANDARD", undefined]);
  // 240p isn't worth it
  expect(from("STANDARD", 0.9)).toBeUndefined();
  const now = STREAMS[3];
  expect(now && slowerServerStream(STREAMS, undefined, now, 0.5)).toBe(STREAMS[4]);
});

it("only offers what the server's been seen to manage, if anything", () => {
  const offered = (managed: number, ...of: Parameters<typeof file>) => {
    const { stream, isQuick } = lighterStream(STREAMS, file(...of), managed) ?? {};
    return [stream?.src.split("=")[1], isQuick];
  };
  // Reading this one is most of the work, so a lower quality hardly helps
  expect(offered(1.6, "hevc", 3840, 1920, 60)).toEqual(["STANDARD", false]);
  expect(offered(1.2, "hevc", 3840, 1920, 60)).toEqual([undefined, undefined]);
  // Normally sure at 720p
  expect(offered(1, "hevc", 1920, 1080, 60)).toEqual(["STANDARD_HD", true]);
  expect(offered(0.6, "hevc", 1920, 1080, 60)).toEqual(["STANDARD", true]);
});

it("has one format's sizes to choose from, and the original", () => {
  const listed = (now: string) =>
    qualitiesOf(STREAMS, now).map(({ stream, size, isNow }) => [
      new URL(stream.src).pathname.split("/").at(-1),
      size,
      isNow,
    ]);
  const asMp4 = listed("http://x/scene/1/stream");
  expect(asMp4[0]).toEqual(["stream", undefined, true]);
  expect(asMp4.slice(1).every(([name]) => name === "stream.mp4")).toBe(true);
  const sizes = asMp4.map(([, size]) => size).filter(Boolean);
  expect(sizes).toEqual(["2160p", "1080p", "720p", "480p", "240p"].filter((size) => sizes.includes(size)));
  expect(sizes).toContain("720p");
  // Stash adds where it starts from
  const asWebm = listed("http://x/scene/1/stream.webm?resolution=STANDARD_HD&start=540");
  expect(asWebm.filter(([, , isNow]) => isNow)).toEqual([["stream.webm", "720p", true]]);
  expect(asWebm.some(([name]) => name === "stream.mp4")).toBe(false);
  expect(qualitiesOf([], undefined)).toEqual([]);
});
