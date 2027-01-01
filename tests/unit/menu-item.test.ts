import { beforeEach, expect, it, vi } from "vitest";
import { addMenuItem, isChosen, switchOnOnce } from "../../src/menu-item.ts";
import type { PluginApi } from "../../src/plugin-api.ts";

let saved: Record<string, unknown> | undefined;
let items: string[] | null;
const changes: unknown[] = [];
beforeEach(() => {
  changes.length = 0;
  vi.stubGlobal("fetch", async (_: unknown, { body }: { body: string }) => {
    const { query, variables } = JSON.parse(body);
    if (query.startsWith("mutation")) changes.push(variables);
    return {
      json: async () => ({
        data: { configuration: { interface: { menuItems: items }, plugins: { "cardboard-vr": saved } } },
      }),
    };
  });
});

it("is switched on once, along with what's there", async () => {
  saved = { lensDistance: 60 };
  items = ["scenes", "tv"];
  expect(await switchOnOnce()).toBe(true);
  expect(changes).toEqual([
    { items: ["scenes", "tv", "vr"] },
    { id: "cardboard-vr", input: { lensDistance: 60, addedToMenu: true } },
  ]);
});

it("stays off once it's been switched off", async () => {
  saved = { addedToMenu: true };
  items = ["scenes"];
  expect(await switchOnOnce()).toBe(false);
  expect(changes).toEqual([]);
});

it("leaves the menu alone if it has everything", async () => {
  saved = undefined;
  items = null;
  expect(isChosen(items)).toBe(true);
  expect(await switchOnOnce()).toBe(false);
  expect(changes).toEqual([{ id: "cardboard-vr", input: { addedToMenu: true } }]);
});

it("looks switched on in Stash's setting as soon as it is, until something there's changed", async () => {
  const changers: Record<string, (props: object) => unknown[]> = {};
  const api = {
    React: {},
    GQL: { useConfigurationQuery: () => ({}) },
    libraries: {},
    components: {},
    patch: {
      before(name: string, change: (props: object) => unknown[]) {
        changers[name] = change;
      },
    },
  };
  addMenuItem(api as unknown as PluginApi, "/vr");
  type Switches = { items: { id: string }[]; checkedIds: string[]; onChange: (ids: string[]) => void };
  const onChange = vi.fn();
  const given = (groupId: string, checkedIds: string[]) =>
    changers.CheckboxGroup?.({ groupId, items: [{ id: "scenes" }], checkedIds, onChange })[0] as Switches;
  saved = undefined;
  items = ["scenes"];
  await switchOnOnce();
  expect(given("others", []).items).toHaveLength(1);
  expect(given("menu-items", ["scenes"]).items.map(({ id }) => id)).toEqual(["scenes", "vr"]);
  expect(given("menu-items", ["scenes"]).checkedIds).toEqual(["scenes", "vr"]);
  // Stash may have it already, and then it's only to be switched off
  const switches = given("menu-items", ["scenes", "vr"]);
  expect(switches.checkedIds).toEqual(["scenes", "vr"]);
  switches.onChange(["scenes"]);
  expect(onChange).toHaveBeenCalledWith(["scenes"]);
  expect(given("menu-items", ["scenes"]).checkedIds).toEqual(["scenes"]);
});
