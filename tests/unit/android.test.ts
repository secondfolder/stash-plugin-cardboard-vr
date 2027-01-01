import { afterEach, describe, expect, it, vi } from "vitest";
import { addWindowOrientation, fillScreen, giveDisplay, presentWithoutFullscreen } from "../../src/android.ts";
import type { Display, Player, Vr } from "../../src/vr-internals.ts";

const settle = () => new Promise((resolve) => setTimeout(resolve));

afterEach(() => vi.unstubAllGlobals());

describe("the display", () => {
  function makeDisplay() {
    const display = {
      isPresenting: false,
      layer_: null,
      wrapForFullscreen: () => "wrapped",
      requestPresent: vi.fn(async () => {}),
      exitPresent: vi.fn(async () => {}),
      endPresent_: vi.fn(),
      fireVRDisplayPresentChange_: vi.fn(),
    };
    return { display: display as unknown as Display, changed: display.fireVRDisplayPresentChange_ };
  }
  const canvas = {} as HTMLCanvasElement;

  it("starts and stops without fullscreen, and says so each time", async () => {
    const { display, changed } = makeDisplay();
    presentWithoutFullscreen(display);
    expect(display.wrapForFullscreen?.(canvas)).toBe(canvas);
    await display.requestPresent?.([{ source: canvas }]);
    expect(display.isPresenting).toBe(true);
    expect(display.layer_?.source).toBe(canvas);
    expect(changed).toHaveBeenCalledTimes(1);

    await display.exitPresent();
    expect(display.isPresenting).toBe(false);
    expect(display.layer_).toBeNull();
    expect(changed).toHaveBeenCalledTimes(2);
    await expect(display.exitPresent()).rejects.toThrow();
  });

  it("is given to a VR player that only looked for WebXR, once that's started", () => {
    const { display } = makeDisplay();
    const vr = { webXRSupported_: true } as Vr;
    giveDisplay(vr, display);
    expect(vr.vrDisplay).toBeUndefined();
    vr.controls3d = { update() {} };
    giveDisplay(vr, display);
    expect(vr).toMatchObject({ vrDisplay: display, webXRSupported_: false });
  });
});

describe("filling the screen", () => {
  function stub({ refused = false } = {}) {
    let full: Element | null = null;
    const changeTo = (element: Element | null) => {
      full = element;
      document.dispatchEvent(new Event("fullscreenchange"));
    };
    Object.defineProperty(document, "fullscreenElement", { get: () => full, configurable: true });
    const exitFullscreen = vi.fn(async () => changeTo(null));
    Object.defineProperty(document, "exitFullscreen", { value: exitFullscreen, configurable: true });
    const orientation = { lock: vi.fn(async () => {}), unlock: vi.fn() };
    vi.stubGlobal("screen", { orientation });
    const requestFullscreen = async () => {
      if (refused) throw new TypeError("Permissions check failed");
      changeTo(document.body);
    };
    return { player: { requestFullscreen } as unknown as Player, orientation, exitFullscreen };
  }

  it("turns the screen on its side, and undoes it all afterwards", async () => {
    const { player, orientation, exitFullscreen } = stub();
    const left = vi.fn();
    const undo = fillScreen(player, left);
    await settle();
    expect(orientation.lock).toHaveBeenCalledWith("landscape-primary");
    undo();
    expect(orientation.unlock).toHaveBeenCalled();
    expect(exitFullscreen).toHaveBeenCalled();
    expect(left).not.toHaveBeenCalled();
  });

  it("says when the viewer goes back out of it", async () => {
    const { player } = stub();
    const left = vi.fn();
    fillScreen(player, left);
    await settle();
    await document.exitFullscreen();
    expect(left).toHaveBeenCalledOnce();
  });

  it("goes on without if it isn't allowed", async () => {
    const { player, orientation, exitFullscreen } = stub({ refused: true });
    const undo = fillScreen(player, vi.fn());
    await settle();
    undo();
    expect(orientation.lock).not.toHaveBeenCalled();
    expect(exitFullscreen).not.toHaveBeenCalled();
  });
});

it.each([
  [0, 0],
  [90, 90],
  [270, -90],
])("says which way round the page is where the browser doesn't: %i°", (angle, turned) => {
  const before = Object.getOwnPropertyDescriptor(window, "orientation");
  Reflect.deleteProperty(window, "orientation");
  vi.stubGlobal("screen", { orientation: Object.assign(new EventTarget(), { angle }) });
  const changed = vi.fn();
  window.addEventListener("orientationchange", changed);
  addWindowOrientation();
  expect(window.orientation).toBe(turned);
  screen.orientation.dispatchEvent(new Event("change"));
  expect(changed).toHaveBeenCalledOnce();
  window.removeEventListener("orientationchange", changed);
  Reflect.deleteProperty(window, "orientation");
  if (before) Object.defineProperty(window, "orientation", before);
});
