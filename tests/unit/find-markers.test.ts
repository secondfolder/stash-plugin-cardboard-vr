import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { findMarker, findMarkers, inScenes } from "../../src/find-markers.ts";

let length: number | undefined;
let markers: object[];
const scene = { id: "7", title: "", files: [{ basename: "a.mp4", duration: 100 }], paths: {}, tags: [{ id: "9" }] };
const marker = (given: object) => ({
  id: "1",
  title: "",
  seconds: 10,
  primary_tag: { name: "Beach" },
  scene,
  ...given,
});
const search = { filter: { per_page: 40, sort: "title", direction: "ASC" }, markers: {}, vrTag: "9" } as const;

beforeEach(() => {
  length = 30;
  markers = [];
  vi.stubGlobal("fetch", async (_: unknown, { body }: { body: string }) => {
    const { query, variables } = JSON.parse(body);
    const general = { defaultMarkerPreviewDuration: length };
    const answer = query.includes("defaultMarkerPreviewDuration")
      ? length === undefined
        ? { errors: [{ message: "Cannot query field" }] }
        : { data: { configuration: { general } } }
      : variables.ids?.[0] === "404"
        ? { errors: [{ message: "scene marker with id 404 not found" }] }
        : { data: { findSceneMarkers: { count: markers.length, scene_markers: markers } } };
    return { json: async () => answer };
  });
});
afterEach(() => vi.unstubAllGlobals());

const ends = async () => (await findMarkers(search, 1)).clips.map(({ to }) => to);

it("plays a marker with no end for as long as Stash is set to, within its video", async () => {
  markers = [{ end_seconds: 15 }, { end_seconds: null }, { end_seconds: 10 }, { seconds: 90 }].map(marker);
  expect(await ends()).toEqual([15, 40, 40, 100]);
  // Older versions of Stash have no such setting
  length = undefined;
  expect(await ends()).toEqual([15, 30, 30, 100]);
});

it("calls them what Stash does", async () => {
  markers = [marker({}), marker({ title: "Sea" })];
  const { clips } = await findMarkers(search, 1);
  expect(clips).toMatchObject([{ title: "Beach", sceneTitle: "a.mp4", scene: "7", vr: true }, { title: "Sea" }]);
});

it("finds one by its number, if there's a video to play", async () => {
  markers = [marker({})];
  expect(await findMarker("1")).toMatchObject({ id: "1", from: 10 });
  expect(await findMarker("404")).toBeUndefined();
  markers = [marker({ scene: { ...scene, files: [] } })];
  expect(await findMarker("1")).toBeUndefined();
});

it("narrows them down by their scenes, apart from any rules of their own", () => {
  const tags = { value: ["3"], modifier: "INCLUDES" };
  expect(inScenes({ tags }, { performer_favorite: true }, { tag: "9", has: false })).toEqual({
    tags,
    scene_filter: {
      file_count: { value: 0, modifier: "GREATER_THAN" },
      tags: { value: ["9"], modifier: "EXCLUDES", depth: 0 },
      performer_favorite: true,
    },
  });
});
