import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Browse } from "../../src/browse.ts";

type Asked = { filter: Record<string, unknown>; scenes: Record<string, unknown>; markers?: object };
let asked: Asked[] = [];
let vrTag: string | undefined;
let fails = false;
let saved: object[] = [];
const COUNT = 100;

/** A Stash with so many videos, the first page of which is 1 to 40 */
function answer(query: string, variables: Asked) {
  if (query.includes("ui")) return { configuration: { ui: { vrTag } } };
  if (query.includes("findTags")) {
    return {
      findTags: {
        tags: [
          { id: "8", name: "vr" },
          { id: "9", name: "VR" },
        ],
      },
    };
  }
  if (query.includes("findSavedFilters")) return { findSavedFilters: saved };
  if (query.includes("general")) return { configuration: { general: {} } };
  asked.push(variables);
  if (query.includes("findSceneMarkers")) {
    const scene = { id: "5", title: "Sea", files: [], paths: { screenshot: "/cover" }, tags: [{ id: "9" }] };
    const start = (Number(variables.filter.page) - 1) * 40 + 1;
    const scene_markers = Array.from({ length: 40 }, (_, i) => ({
      ...{ id: `${start + i}`, title: `Marker ${start + i}`, seconds: 10, end_seconds: 25, scene },
    }));
    return { findSceneMarkers: { count: COUNT, scene_markers } };
  }
  const first = (Number(variables.filter.page) - 1) * 40 + 1;
  const scenes = Array.from({ length: Math.min(40, COUNT - first + 1) }, (_, i) => ({
    id: `${first + i}`,
    title: i ? `Video ${first + i}` : "",
    files: [{ basename: `${first + i}.mp4`, duration: 60 }],
    paths: { screenshot: `/scene/${first + i}/screenshot` },
    tags: i % 2 ? [{ id: "9" }] : [],
  }));
  return { findScenes: { count: COUNT, scenes } };
}
const settled = () => new Promise((resolve) => setTimeout(resolve));

beforeEach(() => {
  asked = [];
  vrTag = "VR";
  fails = false;
  saved = [];
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, value),
  });
  vi.stubGlobal("fetch", async (_: unknown, { body }: { body: string }) => {
    if (fails) throw new Error("No network");
    const { query, variables } = JSON.parse(body);
    return { json: async () => ({ data: answer(query, variables) }) };
  });
});
afterEach(async () => {
  // What's still being asked for would go to a real server otherwise
  await settled();
  vi.unstubAllGlobals();
});

it("finds the newest VR videos to start with, by Stash's own tag for them", async () => {
  const browse = new Browse();
  expect(browse.open(0)).toBe(true);
  expect(browse.items(0, 6, 0)).toEqual([]);
  await settled();
  expect(asked).toEqual([
    {
      filter: { page: 1, per_page: 40, sort: "created_at", direction: "DESC" },
      scenes: { tags: { value: ["9"], modifier: "INCLUDES", depth: 0 } },
    },
  ]);
  expect(browse.count).toBe(COUNT);
  expect(browse.items(0, 2, 0)).toEqual([
    { id: "1", title: "1.mp4", seconds: 60, picture: "/scene/1/screenshot", vr: false },
    { id: "2", title: "Video 2", seconds: 60, picture: "/scene/2/screenshot", vr: true },
  ]);
  // It's still there the next time
  expect(browse.open(60_000)).toBe(false);
  expect(browse.open(3_600_000)).toBe(true);
});

it("loads the rest as they're got to", async () => {
  const browse = new Browse();
  browse.open(0);
  await settled();
  browse.items(10, 16, 0);
  await settled();
  expect(asked).toHaveLength(1);
  expect(browse.items(36, 44, 0).map((found) => found?.id)).toEqual(["37", "38", "39", "40", ...Array(4)]);
  await settled();
  expect(browse.items(36, 44, 0).map((found) => found?.id)).toEqual(["37", "38", "39", "40", "41", "42", "43", "44"]);
  expect(browse.items(96, 104, 0)).toHaveLength(4);
});

it("remembers what's wanted, and turns an order round when it's chosen again", async () => {
  const browse = new Browse();
  browse.change({ show: "flat", unwatched: true, favourites: true }, 0);
  await settled();
  browse.sortBy("rating", 0);
  await settled();
  browse.sortBy("rating", 0);
  await settled();
  expect(asked.at(-1)).toEqual({
    filter: { page: 1, per_page: 40, sort: "rating", direction: "ASC" },
    scenes: {
      tags: { value: ["9"], modifier: "EXCLUDES", depth: 0 },
      play_count: { value: 0, modifier: "EQUALS" },
      performer_favorite: true,
    },
  });
  expect(new Browse().wanted).toEqual(browse.wanted);

  browse.sortBy("random", 0);
  await settled();
  const shuffled = asked.at(-1)?.filter.sort;
  expect(shuffled).toMatch(/^random_\d{8}$/);
  // The same one for every page, or videos would come up twice
  browse.items(38, 44, 0);
  await settled();
  expect(asked.at(-1)?.filter).toMatchObject({ page: 2, sort: shuffled });
});

it("shows them all if Stash hasn't been told which are VR, and says if it can't be reached", async () => {
  vrTag = undefined;
  const browse = new Browse();
  browse.open(0);
  await settled();
  expect(browse.hasVrTag).toBe(false);
  expect(asked[0]?.scenes).toEqual({});

  fails = true;
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const other = new Browse();
  other.open(0);
  await settled();
  expect(other.failed).toBe(true);
  fails = false;
  expect(other.open(10)).toBe(true);
  await settled();
  expect(other.failed).toBe(false);
});

it("goes to one with those around it as the queue, without loading the page", async () => {
  const went = vi.fn();
  window.addEventListener("popstate", went, { once: true });
  const browse = new Browse();
  browse.open(0);
  await settled();
  browse.play("30");
  expect(went).toHaveBeenCalledOnce();
  expect(location.pathname).toBe("/scenes/30");
  const queue = new URLSearchParams(location.search).getAll("qs");
  expect([queue[0], queue.at(-1)]).toEqual(["10", "40"]);
});

it("finds what one of Stash's saved filters does, in its order, and narrows that down", async () => {
  const rules = {
    tags: { value: { items: [{ id: "3", label: "Beach" }], excluded: [], depth: 0 }, modifier: "INCLUDES" },
  };
  const find = { q: "sea", sort: "random_12345678", direction: "ASC" };
  saved = [
    { id: "2", name: "Long" },
    { id: "1", name: "Beach", find_filter: find, object_filter: rules },
  ];
  const browse = new Browse();
  await browse.findSaved();
  expect(browse.savedFilters?.map(({ name }) => name)).toEqual(["Beach", "Long"]);

  browse.use({ id: "1", name: "Beach" }, 0);
  await settled();
  const tags = { value: ["3"], excludes: [], modifier: "INCLUDES", depth: 0 };
  expect(asked.at(-1)).toMatchObject({
    filter: { q: "sea", sort: expect.stringMatching(/^random_/), direction: "ASC" },
    scenes: { tags, AND: { NOT: { tags: { value: ["9"], modifier: "EXCLUDES" } } } },
  });
  browse.change({ show: "all" }, 0);
  await settled();
  expect(asked.at(-1)?.scenes).toEqual({ tags });
  browse.sortBy("title", 0);
  await settled();
  expect(asked.at(-1)?.filter).toMatchObject({ q: "sea", sort: "title" });

  // It's kept for the next time, until it's gone from Stash
  const next = new Browse();
  next.sortBy("saved", 0);
  await settled();
  expect(next.wanted.saved?.name).toBe("Beach");
  saved = [];
  next.change({}, 0);
  await settled();
  expect(next.wanted).toMatchObject({ saved: undefined, sort: "added" });
  expect(asked.at(-1)?.scenes).toEqual({});
});

it("finds markers too, with filters and an order of their own, and plays on from one", async () => {
  const browse = new Browse();
  browse.sortBy("rating", 0);
  await settled();
  browse.turnTo("markers", 0);
  await settled();
  const inVr = {
    file_count: { value: 0, modifier: "GREATER_THAN" },
    tags: { value: ["9"], modifier: "INCLUDES", depth: 0 },
  };
  expect(asked.at(-1)).toEqual({
    filter: { page: 1, per_page: 40, sort: "created_at", direction: "DESC" },
    markers: { scene_filter: inVr },
  });
  expect(browse.items(0, 1, 0)).toMatchObject([
    { id: "1", title: "Marker 1", seconds: 15, vr: true, clip: { scene: "5", sceneTitle: "Sea", cover: "/cover" } },
  ]);
  browse.items(38, 44, 0);
  await settled();
  const list = browse.clipsFrom("42");
  expect([list?.at, list?.clips.length, list?.next?.page]).toEqual([41, 80, 3]);

  // Stash's own filters for markers start with another order, and have rules about the scenes as well
  const rules = { scene_date: { value: { value: "2026-01-02 03:04" }, modifier: "GREATER_THAN" } };
  saved = [{ id: "1", name: "Beach", object_filter: rules }];
  browse.use({ id: "1", name: "Beach" }, 0);
  await settled();
  expect(asked.at(-1)).toMatchObject({
    filter: { sort: "title", direction: "ASC" },
    markers: { scene_date: { value: "2026-01-02T03:04" }, scene_filter: inVr },
  });

  const next = new Browse();
  expect([next.kind, next.wanted.saved?.name]).toEqual(["markers", "Beach"]);
  next.turnTo("scenes", 0);
  await settled();
  expect(next.wanted).toMatchObject({ sort: "rating" });
});

it("keeps what was chosen before there were markers", async () => {
  localStorage.setItem("cardboard-vr-browse", JSON.stringify({ show: "all", sort: "title" }));
  const browse = new Browse();
  expect([browse.kind, browse.wanted.show, browse.wanted.sort]).toEqual(["scenes", "all", "title"]);
  browse.turnTo("markers", 0);
  await settled();
  expect([browse.wanted.show, browse.wanted.sort]).toEqual(["vr", "added"]);
});
