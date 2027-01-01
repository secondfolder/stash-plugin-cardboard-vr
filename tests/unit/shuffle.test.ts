import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { shuffledLink, shuffleVr } from "../../src/shuffle.ts";

let vrTag: string | undefined;
let scenes: { id: string }[];
let asked: { filter: { sort: string } } | undefined;

beforeEach(() => {
  vrTag = "VR";
  scenes = [{ id: "5" }];
  asked = undefined;
  vi.stubGlobal("fetch", async (_: unknown, { body }: { body: string }) => {
    const { query, variables } = JSON.parse(body);
    const answer = () => {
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
