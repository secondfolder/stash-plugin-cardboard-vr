import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HeadControls } from "../../src/head-controls.ts";
import { type Status, tilesFor } from "../../src/menu.ts";
import { aboutY, DEGREES, type Quaternion } from "../../src/quaternion.ts";
import { VideoActions } from "../../src/video-actions.ts";
import type { Player, Vr } from "../../src/vr-internals.ts";

/** Where the menu's being looked at. Drawing it needs three.js, so there's only this much of it */
const gaze = vi.hoisted(() => ({ x: 0, y: 0 }));
vi.mock("../../src/three-parts.ts", () => ({ findParts: () => ({}) }));
vi.mock("../../src/draw.ts", async (original) => ({
  ...(await original<object>()),
  drawMenu: vi.fn(),
  drawNote: vi.fn(),
  drawPointer: vi.fn(),
}));
vi.mock("../../src/panel.ts", () => ({
  Panel: class {
    context = new Proxy({}, { get: () => () => undefined, set: () => true });
    place() {}
    replace() {}
    spin() {}
    drawn() {}
    distanceAt = () => 1;
    lookedAt = () => gaze;
  },
}));

const AHEAD: Quaternion = [0, 0, 0, 1];
const right = (degrees: number) => aboutY(-degrees * DEGREES);
const STATUS: Status = {
  paused: false,
  muted: false,
  hasNext: false,
  hasPrevious: false,
  hasMarkers: false,
  nextMarker: false,
  previousMarker: false,
  addedO: false,
};

let axes: number[];
beforeEach(() => {
  axes = [0, 0, 0, 0];
  Object.defineProperty(navigator, "getGamepads", { value: () => [{ axes }], configurable: true });
});
afterEach(() => {
  Reflect.deleteProperty(navigator, "getGamepads");
});

function setUp() {
  const state = { time: 100, rate: 1, paused: false };
  const player = {
    el: () => document.createElement("div"),
    currentTime: (to = state.time) => {
      state.time = to;
      return to;
    },
    playbackRate: (to = state.rate) => {
      state.rate = to;
      return to;
    },
    duration: () => 36_000,
    paused: () => state.paused,
    pause: () => {
      state.paused = true;
    },
    play: async () => {
      state.paused = false;
    },
    seeking: () => false,
    muted: () => false,
  };
  const actions = new VideoActions(player as unknown as Player);
  vi.spyOn(actions, "prepare").mockResolvedValue();
  const controls = new HeadControls(actions, {
    screening: () => undefined,
    detected: () => undefined,
    show: vi.fn(),
    resize: vi.fn(),
    recentre: vi.fn(),
    fit: () => ({ lensesMm: 64, picturePercent: 100 }),
    moveLenses: vi.fn(),
    changeHeadset: vi.fn(),
    resizePicture: vi.fn(),
    exit: vi.fn(),
  });
  controls.attach({} as Vr);
  let now = 0;
  const look = (head: Quaternion, ms = 16) => {
    for (const until = now + ms; now < until; ) {
      now += 16;
      controls.frame(head, (at) => at, now, false);
    }
  };
  /** Opens the menu with a tap, and chooses this with another */
  const startWinding = () => {
    const tile = tilesFor("main", STATUS).find(({ action }) => action.do === "wind");
    if (!tile) throw new Error("There's no button for it");
    Object.assign(gaze, { x: tile.x + tile.width / 2, y: tile.y + tile.height / 2 });
    controls.tap(AHEAD);
    look(AHEAD);
    controls.tap(AHEAD);
    look(AHEAD);
    // Away from Done
    Object.assign(gaze, { x: 0, y: 0 });
  };
  return { controls, player, state, look, startWinding };
}

describe("winding from the menu", () => {
  it("goes back to the normal speed if a gamepad was already winding", () => {
    const { controls, state, look, startWinding } = setUp();
    axes = [0, 0, 0.3, 0];
    look(AHEAD, 200);
    expect(state.rate).toBeGreaterThan(1);

    startWinding();
    axes = [0, 0, 0, 0];
    look(AHEAD, 400);
    controls.close();
    expect(state).toMatchObject({ rate: 1, paused: false });
  });

  it("stops when the viewer's asked what type of video it is", () => {
    const { controls, state, look, startWinding } = setUp();
    startWinding();
    look(AHEAD, 200);
    look(right(-34), 1000);
    expect(state.paused).toBe(true);

    controls.askForKind();
    look(right(-34));
    expect(state).toMatchObject({ rate: 1, paused: false });
    const { time } = state;
    look(right(-34), 500);
    expect(state.time).toBe(time);
  });
});

describe("playing", () => {
  const openMenuOnPlay = (look: (head: Quaternion) => void, tap: () => void) => {
    const tile = tilesFor("main", { ...STATUS, paused: true }).find(({ icon }) => icon === "play");
    if (!tile) throw new Error("There's no button for it");
    Object.assign(gaze, { x: tile.x + tile.width / 2, y: tile.y + tile.height / 2 });
    tap();
    look(AHEAD);
  };

  it("closes the menu once it's playing", () => {
    const { controls, state, look } = setUp();
    state.paused = true;
    openMenuOnPlay(look, () => controls.tap(AHEAD));
    expect(controls.busy).toBe(true);
    controls.tap(AHEAD);
    look(AHEAD, 50);
    expect(state.paused).toBe(false);
    expect(controls.busy).toBe(false);
  });

  it("has a tap only play, if the browser wouldn't without one", async () => {
    const { controls, player, state, look } = setUp();
    const play = vi.spyOn(player, "play");
    play.mockRejectedValueOnce(Object.assign(new Error("No"), { name: "NotAllowedError" }));
    state.paused = true;
    openMenuOnPlay(look, () => controls.tap(AHEAD));
    controls.tap(AHEAD);
    look(AHEAD);
    expect(play).toHaveBeenCalledTimes(1);
    controls.close();
    await new Promise((resolve) => setTimeout(resolve));
    controls.tap(AHEAD);
    look(AHEAD);
    expect(state.paused).toBe(false);
    expect(controls.busy).toBe(false);
  });
});
