import { describe, expect, it } from "vitest";
import { groupMarkers, markerFrom, markerNear } from "../../src/markers.ts";

const marker = (seconds: number, title: string, tag?: string) => ({
  seconds,
  title,
  ...(tag && { primary_tag: { name: tag } }),
});

describe("markers", () => {
  it("puts those at about the same time together, in order, with each name once", () => {
    const groups = groupMarkers([
      marker(60, "Sunset"),
      marker(10, "Lake"),
      marker(11.5, "", "Boat"),
      marker(12, "Lake"),
      marker(12.5, "Shore"),
    ]);
    expect(groups).toEqual([
      { seconds: 10, names: ["Lake", "Boat"] },
      { seconds: 12.5, names: ["Shore"] },
      { seconds: 60, names: ["Sunset"] },
    ]);
  });

  it("names one that has neither a title nor a tag", () => {
    expect(groupMarkers([marker(1, "")])[0]?.names).toEqual(["Marker"]);
  });

  it("finds the closest, if it's close enough", () => {
    const groups = groupMarkers([marker(10, "a"), marker(20, "b")]);
    expect(markerNear(groups, 14, 5)?.names).toEqual(["a"]);
    expect(markerNear(groups, 17, 5)?.names).toEqual(["b"]);
    expect(markerNear(groups, 40, 5)).toBeUndefined();
    expect(markerNear([], 40, 5)).toBeUndefined();
  });

  it("finds the next and the previous", () => {
    const groups = groupMarkers([marker(10, "a"), marker(20, "b"), marker(30, "c")]);
    const at = (now: number, direction: 1 | -1) => markerFrom(groups, now, direction)?.names[0];
    expect([at(0, 1), at(10, 1), at(9.8, 1), at(25, 1), at(30, 1)]).toEqual(["a", "b", "b", "c", undefined]);
    expect([at(5, -1), at(10, -1), at(15, -1), at(21, -1), at(25, -1)]).toEqual([undefined, undefined, "a", "a", "b"]);
  });
});
