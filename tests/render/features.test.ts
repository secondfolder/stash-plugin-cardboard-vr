import { PNG } from "pngjs";
import { expect, isAndroid, test } from "./fixtures.ts";

/** Each does something in Cardboard mode that could go missing without anything else noticing */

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

test("keeps the screen on until Cardboard mode is left", { tag: "@once" }, async ({ cardboard }) => {
  const { page } = cardboard;
  await page.addInitScript(() => {
    const held = new Set<object>();
    const request = async () => {
      const lock = {
        released: false,
        release: async () => {
          lock.released = true;
          held.delete(lock);
        },
      };
      held.add(lock);
      return lock;
    };
    Object.defineProperty(Navigator.prototype, "wakeLock", { value: { request }, configurable: true });
    Object.assign(window, { screenLocks: held });
  });
  const locks = () => page.evaluate(() => (window as unknown as { screenLocks: Set<object> }).screenLocks.size);
  await cardboard.open();
  expect(await locks()).toBe(0);
  await cardboard.chooseAndEnter("360");
  await cardboard.poll(locks).toBe(1);
  await cardboard.pressBackArrow();
  await cardboard.poll(locks).toBe(0);
});

test("puts the video in front of wherever the head is with Recentre", { tag: "@once" }, async ({ cardboard }) => {
  await cardboard.open();
  await cardboard.chooseAndEnter("360");
  await cardboard.wearHeadset();
  await cardboard.moveHead({ to: [60, 0], ms: 1200 }, { to: [60, 0], ms: 300 });
  expect((await cardboard.cameraFacing()).left).toBe(60);
  await cardboard.tap(0.3, 0.3);
  await cardboard.tapTile("left", "main", "Recentre");
  await cardboard.wait(100);
  expect((await cardboard.cameraFacing()).left).toBe(0);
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
  await cardboard.tapTile("left", "more", "Bigger screen", screening);
  await cardboard.poll(size).toBe(88);
  await cardboard.tapTile("left", "more", "Smaller screen", screening);
  await cardboard.tapTile("left", "more", "Smaller screen", screening);
  await cardboard.poll(size).toBe(73);
  const saved = await cardboard.page.evaluate(() => Object.values(localStorage));
  expect(saved).toContain("0.909");
  expect(cardboard.errors).toEqual([]);
});

test("says so when an Android phone's motion never comes", { tag: "@once" }, async ({ cardboard }) => {
  // biome-ignore lint/suspicious/noSkippedTests: only where it can happen
  test.skip(!isAndroid(cardboard.page), "iPhones say when it's refused");
  const message = cardboard.page.getByText("the browser isn't sharing the phone's motion");
  await cardboard.open();
  await cardboard.chooseAndEnter("360");
  await cardboard.wait(1000);
  expect(await message.isVisible()).toBe(false);
  await cardboard.wait(3200);
  await cardboard.poll(() => message.isVisible()).toBe(true);
});

test("says so when motion is refused", { tag: "@once" }, async ({ cardboard }) => {
  const { page } = cardboard;
  await cardboard.open();
  await page.evaluate(() => {
    const requestPermission = async () => "denied";
    Object.defineProperty(window, "DeviceMotionEvent", { value: { requestPermission }, configurable: true });
    // Stash's menu, whose last choice is "Off"
    const menu = document.querySelector(".vjs-vr-selector");
    for (const label of ["180 LR", "Off"]) {
      const item = document.createElement("div");
      item.className = "vjs-menu-item";
      item.textContent = label;
      menu?.append(item);
    }
    menu?.querySelector<HTMLElement>(".vjs-menu-item")?.click();
  });
  await cardboard.poll(() => page.getByText("The video won't follow your head").isVisible()).toBe(true);
  expect(cardboard.errors).toEqual([]);
});
