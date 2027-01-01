import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let { DEFAULT_SETTINGS, loadSettings, parseSettings, setLensDistance, settings } = await import(
  "../../src/settings.ts"
);

describe("settings", () => {
  beforeEach(async () => {
    // It keeps the settings, which mustn't carry over from one test to the next
    vi.resetModules();
    ({ DEFAULT_SETTINGS, loadSettings, parseSettings, setLensDistance, settings } = await import(
      "../../src/settings.ts"
    ));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("has defaults for what's never been saved", () => {
    expect(parseSettings(undefined)).toEqual(DEFAULT_SETTINGS);
  });

  it("takes a cleared number as unset", () => {
    expect(parseSettings({ lensDistance: 0 }).lensDistanceMm).toBeUndefined();
    expect(parseSettings({ lensDistance: 50 }).lensDistanceMm).toBe(50);
  });

  it("ignores a distance that can't be one between lenses", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const used = (lensDistance: unknown) => parseSettings({ lensDistance }).lensDistanceMm;
    expect([6.4, 44, 81, 640, -64, "64"].map(used)).toEqual(Array(6).fill(undefined));
    expect([45, 80].map(used)).toEqual([45, 80]);
  });

  it("carries on with what it had when Stash can't be reached", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const data = { configuration: { plugins: { "cardboard-vr": { stayOut: true, lensDistance: 60 } } } };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ json: async () => ({ data }) }));
    const had = await loadSettings();
    expect(had).not.toEqual(DEFAULT_SETTINGS);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    expect(await loadSettings()).toEqual(had);
    expect(settings()).toEqual(had);
  });

  it("asks for this plugin's settings only, as others' can hold passwords", async () => {
    const data = { configuration: { plugins: { "cardboard-vr": { stayOut: true } } } };
    const fetch = vi.fn().mockResolvedValue({ json: async () => ({ data }) });
    vi.stubGlobal("fetch", fetch);
    expect((await loadSettings()).enterAutomatically).toBe(false);
    expect(JSON.parse(fetch.mock.calls[0]?.[1].body).query).toContain('plugins(include: ["cardboard-vr"])');
  });

  it("saves the lens distance once it's stopped changing, with the rest as they were", async () => {
    vi.useFakeTimers();
    const data = { configuration: { plugins: { "cardboard-vr": { stayOut: true, lensDistance: 60 } } } };
    const fetch = vi.fn().mockResolvedValue({ json: async () => ({ data }) });
    vi.stubGlobal("fetch", fetch);
    setLensDistance(61);
    setLensDistance(62);
    // Stash still has the old one
    expect((await loadSettings()).lensDistanceMm).toBe(62);
    await vi.advanceTimersByTimeAsync(1000);
    const sent = fetch.mock.calls.map(([, { body }]) => JSON.parse(body)).filter(({ query }) => /mutation/.test(query));
    expect(sent.map(({ variables }) => variables)).toEqual([
      { id: "cardboard-vr", input: { stayOut: true, lensDistance: 62 } },
    ]);
  });
});
