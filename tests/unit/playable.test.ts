import { afterEach, expect, it, vi } from "vitest";
import { isUnplayable } from "../../src/playable.ts";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const SRC = "http://x/scene/1/stream?apikey=k";
const file = (format?: string) => ({ basename: "", width: 960, height: 540, format, size: 691_381_734 });

/** @param range What the server says of how big it is */
function asks(answer: string, range: string | null = "bytes 0-0/691381734") {
  vi.spyOn(HTMLMediaElement.prototype, "canPlayType").mockReturnValue(answer as CanPlayTypeResult);
  const fetched = vi.fn(async (_address: URL, _options: RequestInit) => ({ headers: { get: () => range } }));
  vi.stubGlobal("fetch", fetched);
  return fetched;
}

it("goes by what the browser says of that type of file", async () => {
  const fetched = asks("");
  expect(await isUnplayable(file("matroska"), SRC)).toBe(true);
  expect(HTMLMediaElement.prototype.canPlayType).toHaveBeenCalledWith("video/x-matroska");
  // Only its size, and not the whole file
  const [address, options] = fetched.mock.lastCall ?? [];
  expect([address?.pathname, address?.search]).toEqual(["/scene/1/stream", "?apikey=k"]);
  expect(options?.headers).toEqual({ Range: "bytes=0-0" });
  expect(options?.signal?.aborted).toBe(true);
  asks("maybe");
  expect(await isUnplayable(file("matroska"), SRC)).toBe(false);
});

it("doesn't go by types that there's no telling about", async () => {
  const fetched = asks("");
  // Stash says this of QuickTime's too, which Chrome says it can't play and then does
  for (const format of ["mp4", "ogg", undefined]) expect(await isUnplayable(file(format), SRC)).toBe(false);
  expect(fetched).not.toHaveBeenCalled();
});

it("leaves it alone if what Stash sends isn't that file, or might not be", async () => {
  for (const range of ["bytes 0-0/1000", "bytes 0-0/*", null]) {
    asks("", range);
    expect(await isUnplayable(file("avi"), SRC)).toBe(false);
  }
  vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
  expect(await isUnplayable(file("avi"), SRC)).toBe(false);
});
