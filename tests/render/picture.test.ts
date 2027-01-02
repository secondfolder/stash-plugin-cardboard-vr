import { PNG } from "pngjs";
import { expect, test } from "./fixtures.ts";

test("shows colours as they are in the video, and in the menu", async ({ cardboard }) => {
  cardboard.source = "grey.webm";
  await cardboard.open();
  await cardboard.chooseAndEnter("180_LR");
  await cardboard.wearHeadset();
  await cardboard.poll(() => cardboard.brightness(0.25, 0.3)).toBeCloseTo(64, -1);
  await cardboard.tap(0.3, 0.3);
  // Between the words and the edge of the tile for pausing, which is nearly black
  await cardboard.poll(() => cardboard.brightness(0.297, 0.445)).toBeLessThan(45);
  expect(cardboard.errors).toEqual([]);
});

test("shows an ordinary video on a big screen, chosen by staring at the menu", async ({ cardboard }) => {
  await cardboard.open();
  await cardboard.chooseAndEnter("180_LR");
  await cardboard.wearHeadset();
  await cardboard.flick(0, 20);
  await cardboard.picture("menu");
  await cardboard.stareAt("main", "More");
  await cardboard.stareAt("more", "Video type");
  await cardboard.picture("kind");
  // Its picture's only for looking at. It's above the name
  const middle: [number, number] = [-36, 3];
  await cardboard.moveHead({ to: middle, ms: 500 }, { to: middle, ms: 2500 });
  expect(await cardboard.showingOwnCanvas()).toBe(true);
  expect(await cardboard.page.evaluate(() => window.player.vr().currentProjection_)).toBe("180_LR");
  await cardboard.picture("looking");
  await cardboard.stareAt("kind", "Big screen");
  await cardboard.poll(() => cardboard.showingOwnCanvas()).toBe(true);
  // It stays, in case that wasn't the right one
  await cardboard.moveHead({ to: [0, 0], ms: 300 });
  await cardboard.tapTile("left", "kind", "Close menu");
  // Both halves of the video, in each eye
  await cardboard.poll(() => cardboard.colours(0.2, 0.3, 0.7, 0.8)).toEqual(["red", "blue", "red", "blue"]);
  await cardboard.picture("screen");

  // Looking past its edge brings it along. This one's 80° wide, and its left half red
  await cardboard.moveHead({ to: [30, 0], ms: 1200 }, { to: [0, 0], ms: 1200 });
  expect((await cardboard.cameraFacing()).left).toBe(0);
  await cardboard.moveHead({ to: [70, 0], ms: 3000 }, { to: [70, 0], ms: 900 });
  expect(Math.abs((await cardboard.cameraFacing()).left - 40)).toBeLessThanOrEqual(1);
  await cardboard.picture("dragged");
  await cardboard.moveHead({ to: [30, 0], ms: 1500 });
  expect(Math.abs((await cardboard.cameraFacing()).left)).toBeLessThanOrEqual(1);

  // It's only for VR. The page gets its ordinary video back
  await cardboard.pressBackArrow();
  await cardboard.poll(() => cardboard.page.evaluate(() => window.player.vr().currentProjection_)).toBe("NONE");
  expect(cardboard.errors).toEqual([]);
});

test("shows half a sphere with one picture, when that's chosen", async ({ cardboard }) => {
  const { page } = cardboard;
  await cardboard.open();
  await cardboard.chooseAndEnter("180_LR");
  await cardboard.wearHeadset();
  const acrossBothEyes = () => cardboard.coloursAt([0.15, 0.5], [0.4, 0.5], [0.6, 0.5], [0.85, 0.5]);
  await cardboard.tap(0.3, 0.3);
  await cardboard.tapTile("left", "main", "More");
  await cardboard.tapTile("left", "more", "Video type");
  await cardboard.picture("types");
  await cardboard.tapTile("left", "kind", "180°");
  await cardboard.wait(300);
  // It was 180° already, for each eye
  await cardboard.tapTile("left", "kind", "Same for both");
  await cardboard.poll(() => page.evaluate(() => window.player.vr().currentProjection_)).toBe("360");
  await cardboard.wait(300);
  await cardboard.picture("mono-types");
  await cardboard.tapTile("left", "kind", "Close menu");
  await cardboard.poll(acrossBothEyes).toEqual(["red", "blue", "red", "blue"]);
  await cardboard.picture("half");
  await cardboard.moveHead({ to: [0, 0], ms: 300 });
  await cardboard.tap(0.3, 0.3);
  await cardboard.tapTile("left", "main", "More");
  await cardboard.tapTile("left", "more", "Video type");
  await cardboard.tapTile("left", "kind", "Fisheye 190°");
  await cardboard.wait(300);
  await cardboard.tapTile("left", "kind", "Close menu");
  await cardboard.poll(acrossBothEyes).toEqual(["red", "blue", "red", "blue"]);
  await cardboard.picture("fisheye");

  // And with a picture for each eye, which the library has no fisheye or big screen for. Its left half is red
  for (const shape of ["Fisheye 190°", "Big screen"]) {
    await cardboard.tap(0.3, 0.3);
    await cardboard.tapTile("left", "main", "More");
    await cardboard.tapTile("left", "more", "Video type");
    await cardboard.tapTile("left", "kind", shape);
    await cardboard.wait(300);
    await cardboard.tapTile("left", "kind", "Side by side");
    await cardboard.wait(300);
    await cardboard.tapTile("left", "kind", "Close menu");
    await cardboard.poll(acrossBothEyes).toEqual(["red", "red", "blue", "blue"]);
    await cardboard.picture(`${shape} side by side`);
  }
  expect(cardboard.errors).toEqual([]);
});

test("makes the big screen bigger and smaller, and remembers it", { tag: "@once" }, async ({ cardboard }) => {
  /** How far around the viewer it goes, in degrees */
  const size = () =>
    cardboard.page.evaluate(() => {
      const { array } = (
        window.player.vr() as unknown as {
          movieScreen: { geometry: { attributes: { position: { array: Float32Array } } } };
        }
      ).movieScreen.geometry.attributes.position;
      const turns = Array.from({ length: array.length / 3 }, (_, i) =>
        Math.atan2(array[i * 3] ?? 0, -(array[i * 3 + 2] ?? 0)),
      );
      return Math.round((360 / Math.PI) * Math.max(...turns));
    });
  const screening = { screening: "Screen" } as const;
  await cardboard.open();
  await cardboard.chooseAndEnter("180_LR");
  await cardboard.wearHeadset();
  await cardboard.tap(0.3, 0.3);
  await cardboard.tapTile("left", "main", "More");
  await cardboard.tapTile("left", "more", "Video type");
  await cardboard.tapTile("left", "kind", "Big screen");
  await cardboard.poll(() => cardboard.showingOwnCanvas()).toBe(true);
  await cardboard.poll(size).toBe(80);
  await cardboard.tapTile("left", "kind", "Close menu");

  await cardboard.tap(0.3, 0.3);
  await cardboard.tapTile("left", "main", "More");
  await cardboard.tapTile("left", "more", "Zoom in", screening);
  await cardboard.poll(size).toBe(88);
  await cardboard.tapTile("left", "more", "Zoom out", screening);
  await cardboard.tapTile("left", "more", "Zoom out", screening);
  await cardboard.poll(size).toBe(73);
  const saved = await cardboard.page.evaluate(() => Object.values(localStorage));
  expect(saved).toContain("0.909");
  expect(cardboard.errors).toEqual([]);
});

test("zooms VR videos without starting the player again, and remembers it", async ({ cardboard }) => {
  /** How far round each of the library's shapes goes, in degrees from straight ahead */
  const reaches = () =>
    cardboard.page.evaluate(() => {
      type Shape = {
        material?: { map?: unknown };
        geometry: { attributes: { position: { array: Float32Array } } };
        matrixWorld: { elements: number[] };
      };
      const vr = window.player.vr() as unknown as {
        videoTexture: unknown;
        scene: { traverse(visit: (object: Shape) => void): void };
      };
      const found: number[] = [];
      vr.scene.traverse(({ material, geometry, matrixWorld: { elements: m } }) => {
        if (!material?.map || material.map !== vr.videoTexture) return;
        const { array } = geometry.attributes.position;
        let most = 0;
        for (let i = 0; i < array.length; i += 3) {
          const [x = 0, y = 0, z = 0] = array.slice(i, i + 3);
          const to = (row: number) => (m[row] ?? 0) * x + (m[row + 4] ?? 0) * y + (m[row + 8] ?? 0) * z;
          most = Math.max(most, Math.atan2(Math.hypot(to(0), to(1)), -to(2)));
        }
        found.push(Math.round((most * 180) / Math.PI));
      });
      return found;
    });
  const settings = { screening: "180 LR", zoom: { now: 1, least: 0.7, most: 1.5 } } as const;
  await cardboard.open();
  await cardboard.chooseAndEnter("180_LR");
  await cardboard.wearHeadset();
  expect(await reaches()).toEqual([90, 90]);
  const canvas = await cardboard.page.evaluateHandle(() => window.player.vr().renderedCanvas);
  await cardboard.tap(0.3, 0.3);
  await cardboard.tapTile("left", "main", "More");
  await cardboard.tapTile("left", "more", "Zoom out", settings);
  await cardboard.tapTile("left", "more", "Zoom out", settings);
  await cardboard.tapTile("left", "more", "Zoom out", settings);
  await cardboard.poll(reaches).toEqual([74, 74]);
  await cardboard.picture("zoom");
  expect(await canvas.evaluate((before) => before === window.player.vr().renderedCanvas)).toBe(true);
  await cardboard.tapTile("left", "more", "Close menu", settings);
  await cardboard.expectBothEyes();
  // Its edge is nearer, so looking past there brings it along
  await cardboard.moveHead({ to: [100, 0], ms: 3000 }, { to: [100, 0], ms: 300 });
  expect((await cardboard.cameraFacing()).left).toBe(74);
  await cardboard.picture("edge");

  await cardboard.pressBackArrow();
  await cardboard.poll(reaches).toEqual([90, 90]);
  await cardboard.enter();
  await cardboard.poll(reaches).toEqual([74, 74]);
  expect(cardboard.errors).toEqual([]);
});

test("shows the video even if its poster loads once it's playing", async ({ cardboard, libraries }) => {
  // biome-ignore lint/suspicious/noSkippedTests: only where there's a poster
  test.skip(libraries.videoJsVr === "videojs-vr-1", "It doesn't show posters");
  const { page } = cardboard;
  let sendPoster = () => {};
  const held = new Promise<void>((resolve) => {
    sendPoster = resolve;
  });
  await page.route("**/poster.png", async (route) => {
    await held;
    await route.fulfill({ contentType: "image/png", body: PNG.sync.write(new PNG({ width: 8, height: 4 })) });
  });
  await cardboard.open();
  await page.evaluate(() => {
    const player = window.player as unknown as { poster(address: string): void; hasStarted(): boolean };
    player.poster("/poster.png");
    // The VR player only loads it if the video has yet to start
    const { hasStarted } = player;
    player.hasStarted = () => false;
    window.player.vr().setProjection("180_LR");
    window.player.vr().init();
    player.hasStarted = hasStarted;
  });
  await cardboard.poll(() => cardboard.presenting()).toBe(true);
  await cardboard.expectBothEyes();
  // The VR player puts it right itself when it hears this, as it does each time the video loops in Chrome. Most don't loop
  await page.evaluate(() => {
    window.addEventListener("playing", (event) => event.stopImmediatePropagation(), { capture: true });
  });
  sendPoster();
  await cardboard
    .poll(() => page.evaluate(() => !!(window.player.vr() as unknown as { posterTexture?: object }).posterTexture))
    .toBe(true);
  await cardboard.expectBothEyes();
  expect(cardboard.errors).toEqual([]);
});

test("offers the start while it's stuck getting to another part", async ({ cardboard }) => {
  const { page } = cardboard;
  await cardboard.open();
  await cardboard.chooseAndEnter("360");
  await cardboard.wearHeadset();
  await page.evaluate(() => {
    const video = document.querySelector("video");
    if (!video) return;
    let time = 540;
    video.addEventListener("emptied", () => {
      time = 0;
    });
    Object.defineProperties(video, {
      seeking: { get: () => time > 0, configurable: true },
      // It has everything it needs, so it's not the connection that's slow
      networkState: { value: HTMLMediaElement.NETWORK_IDLE, configurable: true },
      buffered: { value: { length: 1, start: () => 0, end: () => 600 }, configurable: true },
      currentTime: {
        get: () => time,
        set: (to: number) => {
          time = to;
        },
        configurable: true,
      },
    });
  });
  await cardboard.wait(4200);
  await cardboard.picture("stuck");
  await cardboard.tapTile("right", "stuck", "Play from the start");
  await cardboard.wait(50);
  expect(await page.evaluate(() => document.querySelector("video")?.currentTime)).toBe(0);
  // Once it's playing, having been loaded again
  await cardboard.poll(() => cardboard.menuIsShowing()).toBe(false);

  // And from the menu
  await page.evaluate(() => {
    const video = document.querySelector("video");
    if (video) video.currentTime = 540;
  });
  await cardboard.wait(4200);
  await cardboard.tap(0.3, 0.3);
  await cardboard.picture("stuck-menu");
  await cardboard.tapTile("left", "main", "Play from the start", { stuck: true });
  await cardboard.wait(50);
  expect(await page.evaluate(() => document.querySelector("video")?.currentTime)).toBe(0);
  await cardboard.poll(() => cardboard.menuIsShowing()).toBe(false);

  // And once a place on the timeline's been chosen, which leaves only that
  // It's not known for a moment, having been loaded again
  await cardboard.poll(() => page.evaluate(() => (document.querySelector("video")?.duration ?? 0) > 0)).toBe(true);
  await cardboard.tap(0.3, 0.3);
  await cardboard.tapTile("left", "main", "Timeline");
  expect(await page.evaluate(() => document.querySelector("video")?.currentTime)).toBeGreaterThan(1);
  await cardboard.wait(4200);
  await cardboard.picture("stuck-timeline");
  await cardboard.tapTile("right", "timeline", "Play from the start", { stuck: true });
  await cardboard.wait(50);
  expect(await page.evaluate(() => document.querySelector("video")?.currentTime)).toBe(0);
  await cardboard.poll(() => cardboard.menuIsShowing()).toBe(false);
  expect(cardboard.errors).toEqual([]);
});

test("says so if the video plays with no picture, and not for one that has it", async ({ cardboard }) => {
  const { page } = cardboard;
  await cardboard.open();
  await cardboard.chooseAndEnter("360");
  await cardboard.wearHeadset();
  // By the page's own clock, as the video may play at any speed here
  await page.evaluate(() => {
    const video = document.querySelector("video");
    if (!video) return;
    const from = performance.now();
    const plays = {
      currentTime: { get: () => 540 + (performance.now() - from) / 1000, set: () => {} },
      ...{ seeking: { value: false }, readyState: { value: 4 }, paused: { value: false }, ended: { value: false } },
      requestVideoFrameCallback: { value: (shown: () => void) => requestAnimationFrame(shown) },
    };
    for (const [name, as] of Object.entries(plays)) Object.defineProperty(video, name, { ...as, configurable: true });
  });
  // Long enough for it to be known that the browser says when there's a new picture
  await cardboard.wait(4000);
  expect(await cardboard.menuIsShowing()).toBe(false);
  const seeks = (seeking: boolean) =>
    page.evaluate((value) => {
      const video = document.querySelector("video");
      if (video) Object.defineProperty(video, "seeking", { value, configurable: true });
    }, seeking);
  await page.evaluate(() => {
    const video = document.querySelector("video");
    if (video) Object.defineProperty(video, "requestVideoFrameCallback", { value: () => 0, configurable: true });
    const { drawImage } = CanvasRenderingContext2D.prototype;
    CanvasRenderingContext2D.prototype.drawImage = function (...args: unknown[]) {
      if (args[0] !== video) (drawImage as (...args: unknown[]) => void).apply(this, args);
    };
  });
  await seeks(true);
  await cardboard.wait(50);
  await seeks(false);
  await cardboard.wait(3600);
  expect(await cardboard.menuIsShowing()).toBe(true);
  await cardboard.picture("no-picture");
  expect(cardboard.errors).toEqual([]);
});

test("shows that the video's loading, if that takes a while", async ({ cardboard }) => {
  const { page } = cardboard;
  await cardboard.open();
  await cardboard.chooseAndEnter("360");
  await cardboard.wearHeadset();
  const spinner = () =>
    page.evaluate(() => {
      type Hung = { renderOrder: number; visible: boolean };
      const { scene } = window.player.vr() as unknown as { scene: { children: Hung[] } };
      return scene.children.find(({ renderOrder }) => renderOrder === 8)?.visible;
    });
  const loads = (readyState: number) =>
    page.evaluate((state) => {
      const video = document.querySelector("video");
      if (video) Object.defineProperty(video, "readyState", { value: state, configurable: true });
    }, readyState);
  await loads(2);
  await cardboard.wait(1000);
  expect(await spinner()).toBe(false);
  await cardboard.wait(700);
  expect(await spinner()).toBe(true);
  await cardboard.picture("spinner");
  // The menu's there instead
  await cardboard.tap(0.3, 0.3);
  expect(await spinner()).toBe(false);
  await cardboard.tapTile("left", "main", "Close menu");
  await cardboard.wait(50);
  expect(await spinner()).toBe(true);
  await cardboard.wait(5000);
  await cardboard.picture("waiting");
  await loads(4);
  await cardboard.wait(50);
  expect(await spinner()).toBe(false);
  expect(cardboard.errors).toEqual([]);
});
