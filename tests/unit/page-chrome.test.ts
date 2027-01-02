import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  blackAround,
  coverScreen,
  fillWindowOnce,
  keepScreenOn,
  mayKeepScreenOn,
  releaseWindow,
  showOnlyVideo,
  withViewportCover,
} from "../../src/page-chrome.ts";
import type { Player } from "../../src/vr-internals.ts";

describe("withViewportCover", () => {
  it.each([
    ["width=device-width, initial-scale=1", "width=device-width, initial-scale=1, viewport-fit=cover"],
    ["width=device-width,viewport-fit=auto", "width=device-width, viewport-fit=cover"],
    ["width=device-width, viewport-fit=cover", "width=device-width, viewport-fit=cover"],
    ["", "viewport-fit=cover"],
  ])("turns %j into %j", (before, after) => expect(withViewportCover(before)).toBe(after));
});

describe("coverScreen", () => {
  beforeEach(() => {
    document.head.innerHTML = '<meta name="viewport" content="width=device-width,  initial-scale=1">';
  });
  const content = () => document.querySelector<HTMLMetaElement>("meta")?.content;

  it("puts the viewport tag back exactly", () => {
    const restore = coverScreen();
    expect(content()).toContain("viewport-fit=cover");
    restore();
    expect(content()).toBe("width=device-width,  initial-scale=1");
  });

  it("copes without a viewport tag", () => {
    document.head.innerHTML = "";
    expect(() => coverScreen()()).not.toThrow();
  });
});

describe("blackAround", () => {
  beforeEach(() => {
    document.head.innerHTML = '<meta name="theme-color" content="#202b33">';
  });
  const colour = () => document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.content;
  const black = () => document.documentElement.classList.contains("cardboard-vr-black");

  it("is black until it's put back", () => {
    const putBack = blackAround();
    expect([colour(), black()]).toEqual(["#000000", true]);
    putBack();
    expect([colour(), black()]).toEqual(["#202b33", false]);
  });

  it("stays black from the cover to Cardboard mode, until neither needs it", () => {
    const uncover = blackAround();
    const leave = showOnlyVideo();
    uncover();
    uncover();
    expect([colour(), black()]).toEqual(["#000000", true]);
    leave();
    expect([colour(), black()]).toEqual(["#202b33", false]);
  });

  it("copes without a colour to change", () => {
    document.head.innerHTML = "";
    const putBack = blackAround();
    expect(black()).toBe(true);
    putBack();
    expect(black()).toBe(false);
  });
});

describe("filling the window", () => {
  const makePlayer = () => {
    const enterFullWindow = vi.fn(function (this: Player) {
      this.isFullWindow = true;
      this.docOrigOverflow = document.documentElement.style.overflow;
      document.documentElement.style.overflow = "hidden";
      document.body.classList.add("vjs-full-window");
    });
    return { player: { on() {}, enterFullWindow } as unknown as Player, enterFullWindow };
  };
  beforeEach(() => {
    document.documentElement.style.overflow = "";
    document.body.className = "";
  });

  it("ignores a second time, so the page's own scrolling isn't forgotten", () => {
    const { player, enterFullWindow } = makePlayer();
    fillWindowOnce(player);
    player.enterFullWindow?.();
    player.enterFullWindow?.();
    expect(enterFullWindow).toHaveBeenCalledOnce();
    expect(player.docOrigOverflow).toBe("");
  });

  it("gives the page back from a player that went away", () => {
    const { player } = makePlayer();
    document.documentElement.style.overflow = "scroll";
    player.enterFullWindow?.();
    releaseWindow(player);
    expect(document.documentElement.style.overflow).toBe("scroll");
    expect(document.body.className).toBe("");
  });

  it("leaves the page alone if the player wasn't filling the window", () => {
    document.documentElement.style.overflow = "hidden";
    releaseWindow(makePlayer().player);
    expect(document.documentElement.style.overflow).toBe("hidden");
  });
});

describe("mayKeepScreenOn", () => {
  const withRequest = (request: () => Promise<unknown>) =>
    Object.defineProperty(navigator, "wakeLock", { value: { request }, configurable: true });

  it("lets go again, and says if it takes a tap", async () => {
    const release = vi.fn();
    withRequest(async () => ({ release }));
    expect(await mayKeepScreenOn()).toBe(true);
    expect(release).toHaveBeenCalledOnce();
    withRequest(() => Promise.reject(new DOMException("Permission was denied", "NotAllowedError")));
    expect(await mayKeepScreenOn()).toBe(false);
  });

  it("doesn't ask for a tap that wouldn't help", async () => {
    Object.defineProperty(navigator, "wakeLock", { value: undefined, configurable: true });
    expect(await mayKeepScreenOn()).toBe(true);
  });
});

describe("keepScreenOn", () => {
  let lock = { released: false, release: vi.fn(async () => {}) };
  const request = vi.fn(async () => {
    lock = { released: false, release: vi.fn(async () => {}) };
    return lock;
  });
  const settle = () => vi.advanceTimersByTimeAsync(0);
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    Object.defineProperty(navigator, "wakeLock", { value: { request }, configurable: true });
  });
  afterEach(() => vi.useRealTimers());

  it("asks again when the page comes back, and stops when done", async () => {
    const stop = keepScreenOn();
    await settle();
    lock.released = true;
    document.dispatchEvent(new Event("visibilitychange"));
    await settle();
    expect(request).toHaveBeenCalledTimes(2);
    stop();
    expect(lock.release).toHaveBeenCalled();
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("keeps asking if it's refused or let go of, and only then", async () => {
    request.mockRejectedValueOnce(new Error("There's been no tap"));
    const stop = keepScreenOn();
    await settle();
    window.dispatchEvent(new Event("touchend"));
    await settle();
    expect(request).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(request).toHaveBeenCalledTimes(2);
    lock.released = true;
    await vi.advanceTimersByTimeAsync(6000);
    expect(request).toHaveBeenCalledTimes(3);
    stop();
  });

  it("lets go of a lock that arrives after it's done", async () => {
    keepScreenOn()();
    await settle();
    expect(lock.release).toHaveBeenCalledOnce();
  });

  it("copes with being refused, and with browsers that can't", async () => {
    request.mockRejectedValueOnce(new Error("Low Power Mode"));
    expect(keepScreenOn()).not.toThrow();
    Object.defineProperty(navigator, "wakeLock", { value: undefined, configurable: true });
    expect(keepScreenOn()).not.toThrow();
  });
});
