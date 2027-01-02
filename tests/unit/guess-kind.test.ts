import { describe, expect, it } from "vitest";
import { type Clues, guessKind } from "../../src/guess-kind.ts";
import { compareHalves, type Frame } from "../../src/vr-kind.ts";

const VIDEO = { name: "holiday.mp4", width: 3840, height: 1920 };

/** A picture made from what's at each place */
function picture(width: number, height: number, shade: (x: number, y: number) => number) {
  const pixels = Array.from({ length: width * height }, (_, i) => shade(i % width, Math.floor(i / width)));
  return { pixels, width, height };
}
const scenery = (x: number, y: number) => 128 + 60 * Math.sin(x / 7 + y / 11) + 40 * Math.sin((x * y) / 90 + 1);

const kindOf = (shade: (x: number, y: number) => number, video = VIDEO) => {
  const frame = compareHalves(picture(160, 80, shade), 0, 0, 160, 80);
  return sureOf(frame ? [frame, frame, frame] : [], video);
};

/** Undefined if there's too little to go by */
function sureOf(frames: Frame[], about: Partial<Clues>, tagged = true) {
  const { screening, unsure } = guessKind({ ...VIDEO, tags: [], frames, tagged, ...about });
  return unsure ? undefined : screening;
}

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
    expect(kindOf(() => 0, { ...VIDEO, name: "trip_fisheye190_mono.mp4" })).toBe("Fisheye190 Mono");
  });

  it("puts a video that isn't tagged as VR on a big screen", () => {
    const frame = compareHalves(picture(160, 80, scenery), 0, 0, 160, 80);
    const video = { ...VIDEO, width: 1920, height: 1080 };
    expect(sureOf(frame ? [frame, frame, frame] : [], video, false)).toBe("Screen");
  });

  it("needs a video that isn't tagged as VR to have a VR video's shape too", () => {
    const stereo = [{ leftRight: 0.8, topBottom: 0.1 }];
    const stacked = [{ leftRight: 0.1, topBottom: 0.8 }];
    expect(sureOf(stereo, VIDEO, false)).toBe("180 LR");
    expect(sureOf(stereo, { ...VIDEO, width: 1920, height: 1080 }, false)).toBe("Screen");
    expect(sureOf(stacked, { ...VIDEO, width: 2880, height: 2880 }, false)).toBe("360 TB");
    expect(sureOf(stacked, { ...VIDEO, width: 1280, height: 720 }, false)).toBe("Screen");
    expect(sureOf([], { ...VIDEO, name: "holiday LR.mp4" }, false)).toBe("Screen");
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
    // Each has to be the shape that the type says
    expect(kindOf(() => 0, { ...VIDEO, name: "lake 360.mp4", width: 2880, height: 2880 })).toBe("360 TB");
    expect(kindOf(() => 0, { ...VIDEO, name: "lake VR180.mp4" })).toBe("180 LR");
  });

  it("isn't put off by one odd frame", () => {
    const stereo = { leftRight: 0.8, topBottom: 0.1 };
    expect(sureOf([stereo, { leftRight: 0, topBottom: 0.9 }, stereo], VIDEO)).toBe("180 LR");
  });

  it("finds a frame's place in a sheet of them", () => {
    const sheet = picture(320, 80, (x, y) => (x < 160 ? 0 : scenery((x - 160) % 80, y)));
    expect(compareHalves(sheet, 0, 0, 160, 80)).toBeUndefined();
    expect(compareHalves(sheet, 160, 0, 160, 80)?.leftRight).toBeCloseTo(1);
  });
});

describe("the shape of a VR video", () => {
  const STEREO = { leftRight: 0.9, topBottom: 0.1 };
  const guess = (name: string, tags: string[] = [], more: Partial<Clues> = {}) =>
    guessKind({ ...VIDEO, name, tags, frames: [STEREO], tagged: true, ...more });

  it.each([
    // By the name
    ["trip_FISHEYE190.mp4", [], "Fisheye190 LR"],
    ["trip_MKX200.mp4", [], "Fisheye200 LR"],
    ["trip_VRCA220_LR.mp4", [], "Fisheye220 LR"],
    ["trip_RF52.mp4", [], "Fisheye190 LR"],
    ["trip fisheye.mp4", [], "Fisheye190 LR"],
    ["trip_360_LR.mp4", [], "360 LR"],
    ["trip 180 360.mp4", [], "180 LR"],
    // By the tags
    ["trip.mp4", ["150°"], "150 LR"],
    ["trip.mp4", ["180°"], "180 LR"],
    ["trip.mp4", ["360°"], "360 LR"],
    ["trip.mp4", ["Fisheye", "180°"], "Fisheye180 LR"],
    ["trip.mp4", ["Fisheye", "200°"], "Fisheye200 LR"],
    ["trip.mp4", ["Fisheye"], "Fisheye190 LR"],
    ["trip.mp4", ["220°"], "Fisheye220 LR"],
    ["trip.mp4", ["Beach", "180"], "180 LR"],
    // By both
    ["trip_MKX200.mp4", ["Fisheye"], "Fisheye200 LR"],
    ["trip_MKX200.mp4", ["180°"], "Fisheye200 LR"],
    ["trip_MKX200.mp4", ["Fisheye", "360°"], "Fisheye200 LR"],
    ["trip_180_LR.mp4", ["190°"], "180 LR"],
    ["trip_180_LR.mp4", ["Fisheye", "190°"], "Fisheye190 LR"],
    ["trip_360.mp4", ["180°"], "180 LR"],
    ["trip_MKX200.mp4", ["180°", "360°"], "Fisheye200 LR"],
  ])("takes %s with the tags %j to be %s", (name, tags, screening) => {
    expect(guess(name, tags).screening).toBe(screening);
  });

  it("takes a scene with one of the tags for VR, even if Stash doesn't", () => {
    expect(guess("trip_MKX200.mp4", ["Fisheye"], { tagged: false, frames: [] }).screening).toBe("Fisheye200 LR");
    expect(guess("trip_MKX200.mp4", ["Beach"], { tagged: false, frames: [] }).screening).toBe("Screen");
  });

  it("knows a fisheye picture by the black around its circle", () => {
    const from = (outside: number, more: Partial<Clues> = {}) =>
      guess("trip.mp4", [], { frames: [{ ...STEREO, rim: { inside: 90, outside } }], ...more });
    expect(from(3).screening).toBe("Fisheye190 LR");
    expect(from(3).shape.reason).toBe("the picture is a circle with black around it");
    expect(from(3, { width: 3840, height: 2024 }).screening).toBe("Fisheye190 LR");
    expect(from(38).screening).toBe("180 LR");
    // Its halves aren't square, so neither's what's in them
    expect(from(3, { width: 1920, height: 1080 }).screening).toBe("180 LR");
    expect(from(3, { tags: ["180°"] })).toMatchObject({
      screening: "180 LR",
      shape: { against: "The picture is a circle, as fisheye ones are" },
    });
  });

  it("says why, and what says otherwise", () => {
    expect(guess("trip_MKX200_TB.mp4", ["180°"])).toEqual({
      screening: "Fisheye200 LR",
      shape: { reason: 'the file name has "MKX200"', against: 'The tag "180°" says otherwise' },
      layout: { reason: "the left and right halves look alike", against: 'The file name\'s "TB" says otherwise' },
      unsure: undefined,
    });
    expect(guess("trip.mp4", ["180°", "360°"]).shape).toEqual({
      reason: "only a guess, as most side by side videos are",
      against: 'The tags "180°" and "360°" disagree',
    });
    expect(guess("trip_MKX200.mp4", ["Fisheye"]).shape).toEqual({
      reason: 'the scene has the tag "Fisheye", and the file name has "MKX200"',
    });
  });
});
