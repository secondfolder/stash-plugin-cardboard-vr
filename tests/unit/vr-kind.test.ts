import { describe, expect, it } from "vitest";
import { compareHalves, guessKind } from "../../src/vr-kind.ts";

const VIDEO = { name: "holiday.mp4", width: 3840, height: 1920 };

/** A picture made from what's at each place */
function picture(width: number, height: number, shade: (x: number, y: number) => number) {
  const pixels = Array.from({ length: width * height }, (_, i) => shade(i % width, Math.floor(i / width)));
  return { pixels, width, height };
}
const scenery = (x: number, y: number) => 128 + 60 * Math.sin(x / 7 + y / 11) + 40 * Math.sin((x * y) / 90 + 1);

const kindOf = (shade: (x: number, y: number) => number, video = VIDEO) => {
  const frame = compareHalves(picture(160, 80, shade), 0, 0, 160, 80);
  return guessKind(frame ? [frame, frame, frame] : [], video);
};

describe("working out the kind of VR", () => {
  it("tells side by side, stacked and single pictures apart", () => {
    // Each eye sees things from slightly to one side
    expect(kindOf((x, y) => (x < 80 ? scenery(x, y) : scenery(x - 80 + 1, y)))).toBe("180 LR");
    expect(kindOf((x, y) => (y < 40 ? scenery(x, y) : scenery(x + 1, y - 40)))).toBe("360 TB");
    expect(kindOf(scenery)).toBe("360 Mono");
  });

  it("takes one picture that isn't the shape for all round to be half of it", () => {
    expect(kindOf(scenery, { ...VIDEO, width: 1920, height: 1080 })).toBe("180 Mono");
    expect(kindOf(() => 0, { ...VIDEO, name: "trip_180_mono.mp4" })).toBe("180 Mono");
    expect(kindOf(() => 0, { ...VIDEO, name: "trip_fisheye190_mono.mp4" })).toBe("Fisheye Mono");
  });

  it("puts a video that isn't tagged as VR on a big screen", () => {
    const frame = compareHalves(picture(160, 80, scenery), 0, 0, 160, 80);
    const video = { ...VIDEO, width: 1920, height: 1080 };
    expect(guessKind(frame ? [frame, frame, frame] : [], video, false)).toBe("Screen");
  });

  it("needs a video that isn't tagged as VR to have a VR video's shape too", () => {
    const stereo = [{ leftRight: 0.8, topBottom: 0.1 }];
    const stacked = [{ leftRight: 0.1, topBottom: 0.8 }];
    expect(guessKind(stereo, VIDEO, false)).toBe("180 LR");
    expect(guessKind(stereo, { ...VIDEO, width: 1920, height: 1080 }, false)).toBe("Screen");
    expect(guessKind(stacked, { ...VIDEO, width: 2880, height: 2880 }, false)).toBe("360 TB");
    expect(guessKind(stacked, { ...VIDEO, width: 1280, height: 720 }, false)).toBe("Screen");
    expect(guessKind([], { ...VIDEO, name: "holiday LR.mp4" }, false)).toBe("Screen");
  });

  it("goes by the name when the frames are too plain", () => {
    expect(kindOf(() => 0)).toBeUndefined();
    expect(kindOf(() => 0, { ...VIDEO, name: "Trip_180x180_3dh_LR.mp4" })).toBe("180 LR");
    expect(kindOf(() => 0, { ...VIDEO, name: "trip-360-tb.mp4" })).toBe("360 TB");
    expect(kindOf(() => 0, { ...VIDEO, name: "tbilisi.mp4" })).toBeUndefined();
  });

  it('doesn\'t take the French for "or" for over and under', () => {
    expect(kindOf(() => 0, { ...VIDEO, name: "chien ou chat.mp4" })).toBeUndefined();
    expect(kindOf(() => 0, { ...VIDEO, name: "trip_360_OU.mp4" })).toBe("360 TB");
  });

  it("believes the picture over the name", () => {
    const sideBySide = (x: number, y: number) => scenery(x % 80, y);
    expect(kindOf(sideBySide, { ...VIDEO, name: "trip_TB.mp4" })).toBe("180 LR");
  });

  it("isn't fooled by two views with the same sky and ground", () => {
    const sky = (y: number) => 190 - 1.5 * y;
    const shade = (x: number, y: number) => sky(y) + 0.75 * (scenery(x, y) - 128);
    const frame = compareHalves(picture(160, 80, shade), 0, 0, 160, 80);
    expect(frame?.leftRight).toBeLessThan(0.2);
    expect(kindOf(shade)).toBe("360 Mono");
  });

  it("goes by the shape when it looks the same all round", () => {
    const same = (x: number, y: number) => scenery(x % 80, y % 40);
    expect(kindOf(same, { ...VIDEO, width: 1080, height: 1080 })).toBe("360 TB");
  });

  it("knows a name that says it's all round, with one picture", () => {
    expect(kindOf(() => 0, { ...VIDEO, name: "Lake 360_Mono.webm" })).toBe("360 Mono");
    expect(kindOf(() => 0, { ...VIDEO, name: "lake 360.mp4" })).toBe("360 Mono");
    expect(kindOf(() => 0, { ...VIDEO, name: "lake 360.mp4", width: 1920, height: 1080 })).toBeUndefined();
    expect(kindOf(() => 0, { ...VIDEO, name: "lake_360_TB.mp4" })).toBe("360 TB");
  });

  it("isn't put off by one odd frame", () => {
    const stereo = { leftRight: 0.8, topBottom: 0.1 };
    expect(guessKind([stereo, { leftRight: 0, topBottom: 0.9 }, stereo], VIDEO)).toBe("180 LR");
  });

  it("finds a frame's place in a sheet of them", () => {
    const sheet = picture(320, 80, (x, y) => (x < 160 ? 0 : scenery((x - 160) % 80, y)));
    expect(compareHalves(sheet, 0, 0, 160, 80)).toBeUndefined();
    expect(compareHalves(sheet, 160, 0, 160, 80)?.leftRight).toBeCloseTo(1);
  });
});
