import { beforeEach, describe, expect, it, vi } from "vitest";
import { coverScreen, fillWindowOnce, keepScreenOn, releaseWindow, withViewportCover } from "../../src/page-chrome.ts";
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

describe("keepScreenOn", () => {
  const release = vi.fn(async () => {});
  const request = vi.fn(async () => ({ release }));
  const settle = () => new Promise((resolve) => setTimeout(resolve));
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(navigator, "wakeLock", { value: { request }, configurable: true });
  });

  it("asks again when the page comes back, and stops when done", async () => {
    const stop = keepScreenOn();
    await settle();
    document.dispatchEvent(new Event("visibilitychange"));
    await settle();
    expect(request).toHaveBeenCalledTimes(2);
    stop();
    expect(release).toHaveBeenCalled();
    document.dispatchEvent(new Event("visibilitychange"));
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("lets go of a lock that arrives after it's done", async () => {
    keepScreenOn()();
    await settle();
    expect(release).toHaveBeenCalledOnce();
  });

  it("copes with being refused, and with browsers that can't", async () => {
    request.mockRejectedValueOnce(new Error("Low Power Mode"));
    expect(keepScreenOn()).not.toThrow();
    Object.defineProperty(navigator, "wakeLock", { value: undefined, configurable: true });
    expect(keepScreenOn()).not.toThrow();
  });
});
