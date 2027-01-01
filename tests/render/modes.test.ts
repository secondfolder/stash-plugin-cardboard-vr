import { expect, isAndroid, test } from "./fixtures.ts";
import { lenses } from "./helpers.ts";

test("stays out of Cardboard mode when asked to, and puts the page back however it's left", async ({ cardboard }) => {
  cardboard.settings = { stayOut: true };
  await cardboard.open();
  await cardboard.choose("180_LR");
  await cardboard.wait(500);
  expect(await cardboard.presenting()).toBe(false);
  const page = await cardboard.pageState();
  const layout = await cardboard.canvasLayout();

  for (const leave of [() => cardboard.pressBackArrow(), () => cardboard.pressCardboardButton()]) {
    await cardboard.enter();
    // Without fullscreen, video.js fills the page instead
    const fillsPage = !isAndroid(cardboard.page);
    expect(await cardboard.pageState()).toEqual({
      viewport: `width=device-width, initial-scale=1, viewport-fit=cover${fillsPage ? "" : ", minimum-scale=1"}`,
      overflow: fillsPage ? "hidden" : page.overflow,
      fullWindow: fillsPage,
    });
    await leave();
    expect(await cardboard.presenting()).toBe(false);
    expect(await cardboard.pageState()).toEqual(page);
    expect(await cardboard.canvasLayout()).toEqual(layout);
  }

  await cardboard.enter();
  await cardboard.expectBothEyes();
  expect(cardboard.errors).toEqual([]);
});

test("keeps going when the video changes, or another projection is chosen", async ({ cardboard }) => {
  cardboard.settings = { stayOut: true };
  await cardboard.open();
  await cardboard.choose("180_LR");
  const page = await cardboard.pageState();
  await cardboard.enter();
  await cardboard.setSource();
  await cardboard.poll(() => cardboard.showingOwnCanvas()).toBe(true);
  await cardboard.expectBothEyes();

  for (const projection of ["360", "180_LR"] as const) {
    await cardboard.choose(projection);
    await cardboard.poll(() => cardboard.showingOwnCanvas()).toBe(true);
  }
  await cardboard.expectBothEyes();

  await cardboard.pressBackArrow();
  expect(await cardboard.presenting()).toBe(false);
  expect(await cardboard.pageState()).toEqual(page);
  expect(cardboard.errors).toEqual([]);
});

test("leaves Cardboard mode when the projection's turned off or the player goes away, and works again", async ({
  cardboard,
}) => {
  await cardboard.open();
  const page = await cardboard.pageState();
  const isBack = async () => {
    await cardboard.poll(() => cardboard.presenting()).toBe(false);
    expect(await cardboard.pageState()).toEqual(page);
  };
  await cardboard.chooseAndEnter("180_LR");
  await cardboard.choose("NONE");
  await isBack();

  await cardboard.chooseAndEnter("180_LR");
  await cardboard.expectBothEyes();
  await cardboard.page.evaluate(() => window.player.dispose());
  await isBack();

  await cardboard.addPlayer();
  await cardboard.chooseAndEnter("180_LR");
  await cardboard.expectBothEyes();
  await cardboard.pressBackArrow();
  await isBack();
  expect(cardboard.errors).toEqual([]);
});

test("goes into Cardboard mode by itself only when a different kind of VR is chosen", async ({ cardboard }) => {
  await cardboard.open();
  await cardboard.chooseAndEnter("180_LR");
  // A standard Cardboard's, unless told otherwise
  expect(await lenses(cardboard)).toMatchObject({ viewer: "CardboardV2", apart: 0.064 });
  await cardboard.pressBackArrow();
  await cardboard.setSource();
  await cardboard.choose("180_LR");
  await cardboard.wait(500);
  expect(await cardboard.presenting()).toBe(false);
  await cardboard.chooseAndEnter("360");
  expect(cardboard.errors).toEqual([]);
});

test("says so if Cardboard mode can't start", async ({ cardboard }) => {
  await cardboard.page.addInitScript(() => {
    // The VR library can't put its own there
    const none = { get: () => async () => [], set: () => undefined };
    Object.defineProperty(Navigator.prototype, "getVRDisplays", none);
  });
  await cardboard.open();
  await cardboard.page.evaluate(() => {
    window.player.vr().setProjection("360");
    window.player.vr().init();
  });
  await cardboard.wait(5000);
  await cardboard.poll(() => cardboard.page.getByText("Couldn't start Cardboard mode").isVisible()).toBe(true);
  expect(await cardboard.presenting()).toBe(false);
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

test("fills the screen on Android, and leaves when the viewer goes back out of that", async ({ cardboard }) => {
  // biome-ignore lint/suspicious/noSkippedTests: only where it can't work
  test.skip(!isAndroid(cardboard.page), "iPhones can't");
  const { page } = cardboard;
  const filled = () => page.evaluate(() => document.fullscreenElement === window.player.el());
  await cardboard.open();
  const before = await cardboard.pageState();
  await cardboard.chooseAndEnter("180_LR");
  expect(await filled()).toBe(false);
  await cardboard.expectBothEyes();
  await cardboard.pressBackArrow();

  await page.evaluate(() => {
    window.allowFullscreen = true;
    // A computer's can't be
    Object.assign(screen.orientation, { lock: async () => {}, unlock() {} });
  });
  await cardboard.enter();
  await cardboard.poll(filled).toBe(true);
  await cardboard.expectBothEyes();
  // The video changing mustn't end it
  await cardboard.setSource();
  await cardboard.poll(() => cardboard.showingOwnCanvas()).toBe(true);
  await cardboard.expectBothEyes();
  expect(await filled()).toBe(true);

  await page.evaluate(() => document.exitFullscreen());
  await cardboard.poll(() => cardboard.presenting()).toBe(false);
  expect(await cardboard.pageState()).toEqual(before);

  await cardboard.enter();
  await cardboard.poll(filled).toBe(true);
  await cardboard.pressBackArrow();
  await cardboard.poll(filled).toBe(false);
  expect(await cardboard.presenting()).toBe(false);
  expect(cardboard.errors).toEqual([]);
});

test.describe("on other devices", () => {
  test.use({
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/161.0.0.0 Safari/537.36",
  });

  test("does nothing", async ({ cardboard }) => {
    await cardboard.open({ platform: "MacIntel" });
    const forPhones = () => document.documentElement.classList.contains("cardboard-vr");
    expect(await cardboard.page.evaluate(forPhones)).toBe(false);
    expect(cardboard.errors).toEqual([]);
  });
});
