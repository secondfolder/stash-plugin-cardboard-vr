import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { isDevBuild, watchForNewBuild } from "../../src/test-builds.ts";

/** Each answer Stash gives in turn, and then the last one again */
function stash(...versions: (string | undefined)[]) {
  const answer = async () => {
    const version = versions.length > 1 ? versions.shift() : versions[0];
    return { json: async () => ({ data: { plugins: version ? [{ id: "cardboard-vr", version }] : [] } }) };
  };
  const fetch = vi.fn(answer);
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("says once when another test build is there, and not while it's being replaced", async () => {
  stash("0.0.0-dev.1.a", "0.0.0-dev.1.a", undefined, "0.0.0-dev.2.b");
  const found = vi.fn();
  await watchForNewBuild(found);
  await vi.advanceTimersByTimeAsync(9000);
  expect(found).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(20_000);
  expect(found).toHaveBeenCalledOnce();
});

it("leaves everyone else's Stash alone", async () => {
  const fetch = stash("1.1.0", "1.2.0");
  const found = vi.fn();
  await watchForNewBuild(found);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(found).not.toHaveBeenCalled();
  expect(fetch).toHaveBeenCalledOnce();
});

it.each([
  ["1.1.0", false],
  ["1.1.0-dev.1", true],
  ["0.0.0-dev.20270102.abc", true],
  ["0.0.0-version-set-when-releasing", true],
  [undefined, false],
])("knows whether %s is a build for trying out", async (version, isDev) => {
  stash(version);
  expect(await isDevBuild()).toBe(isDev);
});
