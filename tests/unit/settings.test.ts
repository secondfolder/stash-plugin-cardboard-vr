import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS, loadSettings, parseSettings } from "../../src/settings.ts";

describe("settings", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("has defaults for what's never been saved", () => {
    expect(parseSettings(undefined)).toEqual({ enterAutomatically: true, lensDistanceMm: undefined });
  });

  it("takes a cleared number as unset", () => {
    expect(parseSettings({ lensDistance: 0 }).lensDistanceMm).toBeUndefined();
    expect(parseSettings({ lensDistance: 50 }).lensDistanceMm).toBe(50);
  });

  it("carries on with what it had when Stash can't be reached", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    expect(await loadSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it("asks for this plugin's settings only, as others' can hold passwords", async () => {
    const data = { configuration: { plugins: { "cardboard-vr": { stayOut: true } } } };
    const fetch = vi.fn().mockResolvedValue({ json: async () => ({ data }) });
    vi.stubGlobal("fetch", fetch);
    expect((await loadSettings()).enterAutomatically).toBe(false);
    expect(JSON.parse(fetch.mock.calls[0]?.[1].body).query).toContain('plugins(include: ["cardboard-vr"])');
  });
});
