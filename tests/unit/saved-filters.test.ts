import { describe, expect, it } from "vitest";
import { asInput, narrowed } from "../../src/saved-filters.ts";

const beach = { id: "3", label: "Beach" };
const sea = { id: "4", label: "Sea" };

describe("what a saved filter finds", () => {
  it.each<[string, Record<string, unknown>, object]>([
    [
      "tags, with some left out",
      { tags: { value: { items: [beach], excluded: [sea], depth: -1 }, modifier: "INCLUDES_ALL" } },
      { tags: { value: ["3"], excludes: ["4"], modifier: "INCLUDES_ALL", depth: -1 } },
    ],
    [
      "only tags to leave out, as they used to be saved",
      { tags: { value: { items: [beach], depth: 0 }, modifier: "EXCLUDES" } },
      { tags: { value: [], excludes: ["3"], modifier: "INCLUDES", depth: 0 } },
    ],
    [
      "performers, which have none below them",
      { performers: { value: { items: [beach], excluded: [] }, modifier: "INCLUDES" } },
      { performers: { value: ["3"], excludes: [], modifier: "INCLUDES" } },
    ],
    [
      "galleries",
      { galleries: { value: [beach], modifier: "INCLUDES" } },
      { galleries: { value: ["3"], modifier: "INCLUDES" } },
    ],
    [
      "numbers, one of them as they used to be saved",
      {
        rating100: { value: { value: 60 }, modifier: "GREATER_THAN" },
        duration: { value: { value: 60, value2: 120 }, modifier: "BETWEEN" },
        play_count: { value: 2, modifier: "EQUALS" },
      },
      {
        rating100: { value: 60, modifier: "GREATER_THAN" },
        duration: { value: 60, value2: 120, modifier: "BETWEEN" },
        play_count: { value: 2, modifier: "EQUALS" },
      },
    ],
    [
      "whether there's any",
      {
        rating100: { value: {}, modifier: "IS_NULL" },
        date: { value: {}, modifier: "NOT_NULL" },
        title: { value: "", modifier: "IS_NULL" },
      },
      {
        rating100: { value: 0, modifier: "IS_NULL" },
        date: { value: "", modifier: "NOT_NULL" },
        title: { value: "", modifier: "IS_NULL" },
      },
    ],
    [
      "times",
      { created_at: { value: { value: "2026-01-02 03:04" }, modifier: "GREATER_THAN" } },
      { created_at: { value: "2026-01-02T03:04", modifier: "GREATER_THAN" } },
    ],
    [
      "yes and no",
      { organized: { value: "false", modifier: "EQUALS" }, has_markers: { value: "true", modifier: "EQUALS" } },
      { organized: false, has_markers: "true" },
    ],
    [
      "what Stash has names of its own for",
      {
        resolution: { value: "4k", modifier: "GREATER_THAN" },
        orientation: { value: ["Landscape"], modifier: "EQUALS" },
        captions: { value: "English", modifier: "INCLUDES" },
        stash_id_endpoint: { value: { endpoint: "https://a", stashID: "b" }, modifier: "EQUALS" },
        duplicated: { value: "true", modifier: "EQUALS" },
      },
      {
        resolution: { value: "FOUR_K", modifier: "GREATER_THAN" },
        orientation: { value: ["LANDSCAPE"] },
        captions: { value: "en", modifier: "INCLUDES" },
        stash_id_endpoint: { endpoint: "https://a", stash_id: "b", modifier: "EQUALS" },
        duplicated: { duplicated: true },
      },
    ],
    [
      "where the file is, and fields of one's own",
      {
        folder: { value: { items: [beach], excluded: [], depth: -1 }, modifier: "INCLUDES" },
        custom_fields: [{ field: "a", value: ["b"], modifier: "EQUALS" }],
      },
      {
        files_filter: { parent_folder: { value: ["3"], excludes: [], modifier: "INCLUDES", depth: -1 } },
        custom_fields: [{ field: "a", value: ["b"], modifier: "EQUALS" }],
      },
    ],
  ])("has %s", (_, rules, input) => {
    expect(asInput(rules)).toEqual(input);
  });
});

describe("narrowing down what it finds", () => {
  const vr = { tag: "9", has: true };
  const flat = { tag: "9", has: false };
  const without = { tags: { value: ["9"], modifier: "EXCLUDES", depth: 0 } };
  const tags = (value: string[], excludes: string[], modifier = "INCLUDES") => ({
    tags: { value, excludes, modifier, depth: 0 },
  });

  it("goes beside the filter's rules, without a second one for having tags", () => {
    expect(narrowed({ organized: true }, {})).toEqual({ organized: true });
    expect(narrowed(tags(["3"], []), { interactive: true }, vr)).toEqual({
      ...tags(["3"], []),
      AND: { interactive: true, NOT: without },
    });
    expect(narrowed(tags(["3"], []), {}, flat)).toEqual({ ...tags(["3"], []), AND: without });
  });

  it.each<[string, object, typeof vr, object]>([
    ["left out with them", tags(["3", "4"], ["5"]), flat, tags(["3", "4"], ["5", "9"])],
    ["the only one to have", tags([], ["5"]), vr, tags(["9"], ["5"], "INCLUDES_ALL")],
    ["another to have", tags(["3"], ["5"]), vr, tags(["3", "9"], ["5"], "INCLUDES_ALL")],
    ["one of several already", tags(["3", "9"], ["5"]), vr, tags(["9"], ["5"])],
    ["not possible", tags(["3", "4"], ["5"]), vr, tags(["3", "4"], ["5"])],
  ])("goes in with the tags that the filter leaves out: %s", (_, scenes, by, found) => {
    expect(narrowed(scenes, {}, by)).toEqual(found);
  });
});
