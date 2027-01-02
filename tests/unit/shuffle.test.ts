import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { shuffledLink, shuffleMarkers, shuffleVr, startWith } from "../../src/shuffle.ts";

let vrTag: string | undefined;
let scenes: { id: string }[];
let markers: { id: string }[];
let asked: { filter: { sort: string } } | undefined;

beforeEach(() => {
  vrTag = "VR";
  scenes = [{ id: "5" }];
  markers = ["1", "2", "3"].map((id) => ({
    id,
    seconds: Number(id) - 1,
    scene: { id: `${id}0`, files: [{}], paths: {}, tags: [] },
  }));
  asked = undefined;
  vi.stubGlobal("fetch", async (_: unknown, { body }: { body: string }) => {
    const { query, variables } = JSON.parse(body);
    const answer = () => {
      if (query.includes("general")) return { configuration: { general: {} } };
      if (query.includes("findSceneMarkers"))
        return {
          findSceneMarkers: {
            count: markers.length,
            scene_markers: markers.filter((each) => !variables.ids || variables.ids.includes(each.id)),
          },
        };
      if (query.includes("configuration")) return { configuration: { ui: { vrTag } } };
      if (query.includes("findTags"))
        return {
          findTags: {
            tags: [
              { id: "8", name: "vr" },
              { id: "9", name: "VR" },
            ],
          },
        };
      if (query.includes("findScene(")) return { findScene: variables.id === "404" ? null : { files: [{ id: "1" }] } };
      asked = variables;
      return { findScenes: { scenes } };
    };
    return { json: async () => ({ data: answer() }) };
  });
});
afterEach(() => vi.unstubAllGlobals());

it("writes the queue the way Stash reads it", () => {
  const { pathname, searchParams } = new URL(shuffledLink("5", "9", "random_12345678"), "http://stash");
  expect(pathname).toBe("/scenes/5");
  expect(searchParams.get("qsort")).toBe("random_12345678");
  expect(searchParams.get("qfp")).toBe("1");
  expect(searchParams.get("continue")).toBe("true");
  expect(searchParams.getAll("qfc")).toEqual([
    '("type":"tags","modifier":"INCLUDES","value":("items":[("id":"9","label":"VR")],"excluded":[],"depth":0))',
    '("type":"file_count","value":("value":0),"modifier":"GREATER_THAN")',
  ]);
});

it("starts with the first in the same order as the queue", async () => {
  const found = await shuffleVr();
  if (!("link" in found)) throw new Error("There should be one");
  expect(found.link).toMatch(/^\/scenes\/5\?/);
  expect(asked).toMatchObject({ filter: { page: 1 }, scenes: { tags: { value: ["9"] } } });
  expect(asked?.filter.sort).toBe(new URL(found.link, "http://stash").searchParams.get("qsort"));
});

it("says why there are none", async () => {
  scenes = [];
  expect(await shuffleVr()).toEqual({ problem: "no-videos", tag: "VR" });
  vrTag = "Gone";
  expect(await shuffleVr()).toEqual({ problem: "no-tag" });
  vrTag = undefined;
  expect(await shuffleVr()).toEqual({ problem: "no-tag" });
});

it("starts with the one that's asked for, and has the others follow", async () => {
  scenes = [{ id: "5" }, { id: "7" }, { id: "6" }];
  expect(await startWith("7")).toEqual({ link: "/scenes/7?qs=7&qs=5&qs=6&continue=true" });
  // It needn't be a VR one
  expect(await startWith("3", "?t=90")).toEqual({ link: "/scenes/3?t=90&qs=3&qs=5&qs=7&qs=6&continue=true" });
  expect(await startWith("7", "?qs=1&qs=7")).toEqual({ link: "/scenes/7?qs=1&qs=7" });
  expect(await startWith("404")).toEqual({ problem: "not-found" });
  vrTag = undefined;
  expect(await startWith("7")).toEqual({ link: "/scenes/7" });
});

it("starts with markers, or with one of them and has the others follow", async () => {
  const ids = (found: Awaited<ReturnType<typeof shuffleMarkers>>) =>
    "link" in found ? [found.link, ...(found.clips?.clips.map(({ id }) => id) ?? [])] : found;
  // To Stash, 0 would be wherever it was last left
  expect(ids(await shuffleMarkers())).toEqual(["/scenes/10?t=0.001", "1", "2", "3"]);
  expect(ids(await shuffleMarkers("2"))).toEqual(["/scenes/20?t=1", "2", "1", "3"]);
  expect(await shuffleMarkers("404")).toEqual({ problem: "marker-not-found" });
  vrTag = undefined;
  expect(ids(await shuffleMarkers("2"))).toEqual(["/scenes/20?t=1", "2"]);
  expect(await shuffleMarkers()).toEqual({ problem: "no-tag" });
  vrTag = "VR";
  markers = [];
  expect(await shuffleMarkers()).toEqual({ problem: "no-markers" });
});
