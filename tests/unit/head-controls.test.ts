import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { drawMenu, drawNote } from "../../src/draw.ts";
import { HeadControls } from "../../src/head-controls.ts";
import { type Status, TIMELINE, tilesFor } from "../../src/menu.ts";
import { aboutX, aboutY, DEGREES, multiply, type Quaternion } from "../../src/quaternion.ts";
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
    visible = false;
    placedFrom = AHEAD;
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
  vi.restoreAllMocks();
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
  const centring = { hold: vi.fn(), letGo: vi.fn(), cancelHold: vi.fn(), toggleDrift: vi.fn() };
  const controls = new HeadControls(actions, {
    screening: () => undefined,
    detected: () => undefined,
    show: vi.fn(),
    zoomBy: vi.fn(),
    zoom: () => ({ now: 1, least: 0.7, most: 2 }),
    ...centring,
    base: () => AHEAD,
    drifts: () => false,
    drifting: () => undefined,
    fit: () => ({ lensesMm: 64, picturePercent: 100 }),
    moveLenses: vi.fn(),
    changeHeadset: vi.fn(),
    resizePicture: vi.fn(),
    exit: vi.fn(),
  });
  controls.attach({} as Vr);
  let now = 0;
  const look = (head: Quaternion, ms = 16, flicks = false) => {
    for (const until = now + ms; now < until; ) {
      now += 16;
      controls.frame(head, (at) => at, now, flicks);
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
  const startRecentring = () => {
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const tile = tilesFor("main", STATUS).find(({ action }) => action.do === "recentre");
    if (!tile) throw new Error("There's no button for it");
    Object.assign(gaze, { x: tile.x + tile.width / 2, y: tile.y + tile.height / 2 });
    controls.tap(AHEAD);
    look(AHEAD);
    controls.tap(AHEAD);
    look(AHEAD);
  };
  return { controls, player, state, look, startWinding, centring, startRecentring, actions };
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

  it("plays by staring at a button that's in the video, once it's been looked away from", () => {
    const { controls, state, look } = setUp();
    state.paused = true;
    Object.assign(gaze, { x: 96, y: 96 });
    look(AHEAD, 3000);
    expect(state.paused).toBe(true);
    Object.assign(gaze, { x: 900, y: 96 });
    look(AHEAD, 100);
    Object.assign(gaze, { x: 96, y: 96 });
    look(AHEAD, 900);
    expect(state.paused).toBe(true);
    look(AHEAD, 200);
    expect(state.paused).toBe(false);
    expect(controls.busy).toBe(false);
  });

  it("plays when one of those is tapped, and opens the menu beside them", () => {
    for (const x of [96, 900]) {
      const { controls, state, look } = setUp();
      state.paused = true;
      Object.assign(gaze, { x, y: 96 });
      look(AHEAD, 1000);
      controls.tap(AHEAD);
      look(AHEAD);
      expect([state.paused, controls.busy]).toEqual(x === 96 ? [false, false] : [true, true]);
    }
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

describe("staring at a button", () => {
  it("goes on, with it still lit up, if the head slips off it for a moment", () => {
    const { controls, state, look } = setUp();
    const pause = tilesFor("main", STATUS).find(({ action }) => action.do === "pause");
    if (!pause) throw new Error("There's no button for it");
    const on = { x: pause.x + pause.width / 2, y: pause.y + pause.height / 2 };
    const off = { x: on.x, y: pause.y - 5 };
    const lit = () =>
      vi
        .mocked(drawMenu)
        .mock.lastCall?.slice(3, 6)
        .filter((_, i) => i !== 1);
    Object.assign(gaze, off);
    controls.tap(AHEAD);
    look(AHEAD, 200);
    Object.assign(gaze, on);
    look(AHEAD, 600);
    const before = lit();
    expect(before).toEqual([expect.objectContaining({ label: "Pause" }), expect.any(Number)]);
    Object.assign(gaze, off);
    look(AHEAD, 64);
    expect(lit()).toEqual(before);
    Object.assign(gaze, on);
    look(AHEAD, 320);
    expect(state.paused).toBe(true);
    Object.assign(gaze, off);
    look(AHEAD, 200);
    expect(lit()).toEqual([undefined, undefined]);
  });
});

describe("while it takes long to get to a part of the video", () => {
  // The tests' page has no such numbers
  beforeEach(() => void vi.stubGlobal("HTMLMediaElement", { HAVE_FUTURE_DATA: 3, NETWORK_IDLE: 1 }));
  afterEach(() => void vi.unstubAllGlobals());

  const isStuck = () => {
    const all = setUp();
    const video = Object.assign(new EventTarget(), {
      ...{ seeking: true, currentTime: 540, readyState: 1, networkState: 2, paused: false, ended: false, error: null },
      buffered: { length: 0 },
      load: () => {
        all.state.time = 0;
      },
    });
    vi.spyOn(all.actions, "video", "get").mockReturnValue(video as unknown as HTMLVideoElement);
    all.state.time = 540;
    vi.spyOn(all.actions, "title", "get").mockReturnValue("The video's title");
    vi.spyOn(performance, "now").mockReturnValue(0);
    const offered = tilesFor("main", { ...STATUS, stuck: true }).find(({ action }) => action.do === "restart");
    if (!offered) throw new Error("There's no button for it");
    Object.assign(gaze, { x: offered.x + offered.width / 2, y: offered.y + offered.height / 2 });
    return { ...all, video };
  };
  const said = () => vi.mocked(drawNote).mock.lastCall?.[1].words;

  it("says so without the menu, and above the menu's buttons, with the title still in its middle", () => {
    const { controls, look } = isStuck();
    vi.mocked(drawNote).mockClear();
    look(AHEAD, 5900);
    expect(said()).toBeUndefined();
    look(AHEAD, 3000);
    expect(said()).toBe("Still getting to 9:00 in the video (8 s so far)");
    controls.tap(AHEAD);
    look(AHEAD, 1100);
    const drawn = vi.mocked(drawMenu).mock.lastCall;
    expect(drawn?.[6]).toEqual(["The video's title"]);
    expect(drawn?.[10]).toEqual({ words: expect.stringMatching(/^Still getting to 9:00/), isIssue: true });
  });

  it("doesn't make a problem of it while it's only loading", () => {
    const { controls, look } = isStuck();
    look(AHEAD, 2000);
    controls.tap(AHEAD);
    look(AHEAD, 1100);
    expect(vi.mocked(drawMenu).mock.lastCall?.[10]).toEqual({ words: "Loading...", isIssue: false });
  });

  /** Looks at the button that's over the video */
  const lookAtButton = () => {
    const [button] = tilesFor("stuck", STATUS);
    if (!button) throw new Error("There's no button for it");
    Object.assign(gaze, { x: button.x + button.width / 2, y: button.y + button.height / 2 });
  };

  it("offers the start over the video too, to stare at or tap", () => {
    for (const way of ["stare", "tap"]) {
      const { controls, state, look } = isStuck();
      Object.assign(gaze, { x: 0, y: 0 });
      look(AHEAD, 13_000);
      expect(vi.mocked(drawMenu).mock.lastCall?.[1]).toBe("stuck");
      // The video can still be looked around
      expect(controls.busy).toBe(false);
      lookAtButton();
      look(AHEAD, 500);
      expect(state.time).toBe(540);
      if (way === "tap") controls.tap(AHEAD);
      look(AHEAD, way === "tap" ? 16 : 1200);
      expect(state.time).toBe(0);
    }
  });

  it("takes that away once it's loaded", () => {
    const { controls, state, look, video } = isStuck();
    Object.assign(gaze, { x: 0, y: 0 });
    look(AHEAD, 13_000);
    Object.assign(video, { seeking: false, readyState: 4 });
    look(AHEAD);
    lookAtButton();
    look(AHEAD, 3000);
    expect(state.time).toBe(540);
    expect(controls.busy).toBe(false);
  });

  it("brings that along if the viewer turns away from it", () => {
    const { controls, look } = isStuck();
    Object.assign(gaze, { x: 0, y: 0 });
    const putsIt = vi.spyOn(controls as unknown as { open(...args: unknown[]): void }, "open");
    look(AHEAD, 13_000);
    look(right(20), 2000);
    expect(putsIt).toHaveBeenCalledTimes(1);
    look(right(60), 2000);
    expect(putsIt).toHaveBeenCalledTimes(2);
    expect(putsIt).toHaveBeenLastCalledWith("stuck", right(60), right(60));
  });

  it("plays from the start if that's chosen, and closes the menu once it does", () => {
    const { controls, state, look, video } = isStuck();
    look(AHEAD, 13_000);
    controls.tap(AHEAD);
    look(AHEAD);
    controls.tap(AHEAD);
    look(AHEAD);
    expect(state).toMatchObject({ time: 0, paused: false });
    expect(controls.busy).toBe(true);
    Object.assign(video, { seeking: false, currentTime: 0, readyState: 4 });
    look(AHEAD, 50);
    expect(controls.busy).toBe(false);
  });

  it("doesn't take staring at the button that was there as choosing the one that's taken its place", () => {
    const { controls, state, look } = isStuck();
    look(AHEAD, 11_000);
    controls.tap(AHEAD);
    const button = { ...gaze };
    Object.assign(gaze, { x: 0, y: 0 });
    look(AHEAD, 500);
    Object.assign(gaze, button);
    look(AHEAD, 3000);
    expect(state.time).toBe(540);
    // Having looked away from it, it can be chosen
    Object.assign(gaze, { x: 0, y: 0 });
    look(AHEAD, 200);
    Object.assign(gaze, button);
    look(AHEAD, 1700);
    expect(state.time).toBe(0);
  });

  const stuckWith = (isQuick: boolean) => {
    const all = isStuck();
    Object.assign(all.video, { networkState: 1, buffered: { length: 1, start: () => 0, end: () => 600 } });
    const stream = { src: "http://x/scene/1/stream.mp4?resolution=FULL_HD", offset: true };
    vi.spyOn(all.actions, "lighter", "get").mockReturnValue({ stream, isQuick });
    const keepPlace = vi.spyOn(all.actions, "keepPlace").mockImplementation(() => {
      vi.spyOn(all.actions, "isConverted", "get").mockReturnValue(true);
      vi.spyOn(all.actions, "lighter", "get").mockReturnValue(undefined);
      return "1080p";
    });
    Object.assign(gaze, { x: 0, y: 0 });
    return { ...all, keepPlace };
  };

  it("has the video converted by itself if that's sure to be quick, and says so", () => {
    const { look, keepPlace } = stuckWith(true);
    vi.mocked(drawNote).mockClear();
    look(AHEAD, 3900);
    expect(keepPlace).not.toHaveBeenCalled();
    look(AHEAD, 200);
    expect(keepPlace).toHaveBeenCalledTimes(1);
    expect(said()).toBe("Lowering the quality to 1080p to get to 9:00 sooner");
  });

  it("says why if it's that there's no picture", () => {
    const { controls, look, keepPlace, video } = stuckWith(true);
    Object.assign(video, { seeking: false, readyState: 4 });
    const { waiting } = controls as unknown as { waiting: { picture: { frame(): boolean } } };
    vi.spyOn(waiting.picture, "frame").mockReturnValueOnce(true).mockReturnValue(false);
    vi.mocked(drawNote).mockClear();
    look(AHEAD, 50);
    expect(keepPlace).toHaveBeenCalledTimes(1);
    expect(said()).toBe("Lowering the quality to 1080p, as your browser can't show this part");
  });

  it("says so if the browser can't play the file at all", () => {
    const { look, actions } = stuckWith(false);
    vi.spyOn(actions, "skipUnplayable").mockReturnValueOnce({ size: "480p" });
    look(AHEAD);
    expect(said()).toBe("Your browser can't play this type of file, so your server is converting it to 480p");
  });

  it("only offers that if it's the viewer who chose the original", () => {
    const { look, keepPlace, actions } = stuckWith(true);
    actions.hasChosen = true;
    look(AHEAD, 4500);
    expect(keepPlace).not.toHaveBeenCalled();
    expect(vi.mocked(drawMenu).mock.lastCall?.[2]).toEqual(tilesFor("stuck", { ...STATUS, canKeepPlace: true }));
  });

  it("asks first if it might not be", () => {
    const { look, keepPlace, controls } = stuckWith(false);
    look(AHEAD, 4500);
    expect(keepPlace).not.toHaveBeenCalled();
    const offered = tilesFor("stuck", { ...STATUS, canKeepPlace: true });
    expect(vi.mocked(drawMenu).mock.lastCall?.[2]).toEqual(offered);
    const button = offered.find(({ action }) => action.do === "keepPlace");
    if (!button) throw new Error("There's no button for it");
    Object.assign(gaze, { x: button.x + button.width / 2, y: button.y + button.height / 2 });
    look(AHEAD);
    controls.tap(AHEAD);
    look(AHEAD);
    expect(keepPlace).toHaveBeenCalledTimes(1);
  });

  it("says so and offers the same once a place on the timeline's been chosen", () => {
    const { look, keepPlace, controls, video } = stuckWith(false);
    const buffered = { length: 1, start: () => 0, end: () => 36_000 };
    Object.assign(video, { seeking: false, readyState: 4, buffered });
    Object.assign(gaze, { x: TIMELINE.x + TIMELINE.width / 2, y: TIMELINE.y + TIMELINE.height / 2 });
    controls.tap(AHEAD);
    look(AHEAD);
    controls.tap(AHEAD);
    look(AHEAD);
    Object.assign(video, { seeking: true, readyState: 1 });
    // Where the buttons will be, which aren't chosen by having looked there already
    const offered = tilesFor("timeline", { ...STATUS, stuck: true, canKeepPlace: true });
    const button = offered.find(({ action }) => action.do === "keepPlace");
    if (!button) throw new Error("There's no button for it");
    Object.assign(gaze, { x: button.x + button.width / 2, y: button.y + button.height / 2 });
    look(AHEAD, 6000);
    const drawn = vi.mocked(drawMenu).mock.lastCall;
    expect(drawn?.[1]).toBe("timeline");
    expect(drawn?.[2]).toEqual(offered);
    expect(drawn?.[10]).toEqual({ words: expect.stringMatching(/^Your browser is slow to get to/), isIssue: true });
    expect(keepPlace).not.toHaveBeenCalled();
    // By now
    vi.spyOn(performance, "now").mockReturnValue(6100);
    controls.tap(AHEAD);
    look(AHEAD);
    expect(keepPlace).toHaveBeenCalledTimes(1);
    look(AHEAD);
    expect(vi.mocked(drawMenu).mock.lastCall?.[10]).toMatchObject({
      words: expect.stringMatching(/^Lowering the quality/),
      isIssue: false,
    });
  });
});

describe("recentring from the menu", () => {
  it("holds what's pointed at once the head's still, and lets go of it once it's still again", () => {
    const { controls, look, centring, startRecentring } = setUp();
    startRecentring();
    // Not the button that was being looked at
    look(AHEAD, 3000);
    expect(centring.hold).not.toHaveBeenCalled();
    look(right(30), 1000);
    expect(centring.hold).not.toHaveBeenCalled();
    look(right(30), 300);
    expect(centring.hold).toHaveBeenCalledTimes(1);
    expect(controls.busy).toBe(true);
    // Time to turn back
    look(right(30), 1500);
    expect(centring.letGo).not.toHaveBeenCalled();
    look(right(2), 1300);
    expect(centring.letGo).toHaveBeenCalledExactlyOnceWith(right(2));
    expect(controls.busy).toBe(false);
  });

  it("does each step with a tap", () => {
    const { controls, look, centring, startRecentring } = setUp();
    startRecentring();
    for (const at of [right(20), right(5)]) {
      look(at);
      controls.tap(AHEAD);
      look(at);
    }
    expect(centring.hold).toHaveBeenCalledExactlyOnceWith(right(20));
    expect(centring.letGo).toHaveBeenCalledExactlyOnceWith(right(5));
    expect(controls.busy).toBe(false);
  });

  it("puts the video back after a nod, or if another video starts", () => {
    for (const way of ["nod", "video"]) {
      const { controls, look, centring, startRecentring, actions } = setUp();
      startRecentring();
      look(right(20), 1400, true);
      expect(centring.hold).toHaveBeenCalledTimes(1);
      if (way === "video") vi.spyOn(actions, "sceneId", "get").mockReturnValue("another");
      else
        for (let i = 0; i <= 24; i++) {
          look(multiply(right(20), aboutX(-15 * Math.sin((i / 24) * Math.PI) * DEGREES)), 16, true);
        }
      look(right(20), 100, true);
      expect(centring.letGo).not.toHaveBeenCalled();
      expect(centring.cancelHold).toHaveBeenCalled();
      expect(controls.busy).toBe(false);
    }
  });
});

describe("the VR player starting again", () => {
  it.each([
    ["1", "more"],
    ["2", undefined],
  ])("keeps the menu only if it's for the same video, which was 1 and is now %s", (scene, page) => {
    const { controls, look, actions } = setUp();
    const inPlayer = vi.spyOn(actions, "sceneInPlayer", "get").mockReturnValue("1");
    const tile = tilesFor("main", STATUS).find(({ label }) => label === "More");
    if (!tile) throw new Error("There's no button for it");
    Object.assign(gaze, { x: tile.x + tile.width / 2, y: tile.y + tile.height / 2 });
    controls.tap(AHEAD);
    look(AHEAD);
    controls.tap(AHEAD);
    look(AHEAD);
    inPlayer.mockReturnValue(scene);
    // Its details can have been loaded already
    vi.spyOn(actions, "sceneId", "get").mockReturnValue(scene);
    controls.attach({} as Vr);
    vi.mocked(drawMenu).mockClear();
    look(AHEAD);
    expect(vi.mocked(drawMenu).mock.lastCall?.[1]).toBe(page);
  });
});
