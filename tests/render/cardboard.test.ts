import type { Page } from "@playwright/test";
import { PNG } from "pngjs";
import { type CardboardPage, expect, isAndroid, test } from "./fixtures.ts";

test("draws the left and right halves of the video, one to each eye", async ({ cardboard }) => {
  await cardboard.open();
  await cardboard.chooseAndEnter("180_LR");
  await cardboard.expectBothEyes();
  expect(cardboard.errors).toEqual([]);
});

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

test("goes back to how the page was, however Cardboard mode is left", async ({ cardboard }) => {
  cardboard.settings = { stayOut: true };
  await cardboard.open();
  await cardboard.choose("180_LR");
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

test("keeps going when the video changes", async ({ cardboard }) => {
  cardboard.settings = { stayOut: true };
  await cardboard.open();
  await cardboard.choose("180_LR");
  const page = await cardboard.pageState();
  await cardboard.enter();
  await cardboard.setSource();
  await cardboard.poll(() => cardboard.showingOwnCanvas()).toBe(true);
  await cardboard.expectBothEyes();

  await cardboard.pressBackArrow();
  expect(await cardboard.presenting()).toBe(false);
  expect(await cardboard.pageState()).toEqual(page);
  expect(cardboard.errors).toEqual([]);
});

test("keeps going when another projection is chosen", async ({ cardboard }) => {
  await cardboard.open();
  await cardboard.chooseAndEnter("360");
  await cardboard.choose("180_LR");
  await cardboard.poll(() => cardboard.showingOwnCanvas()).toBe(true);
  await cardboard.expectBothEyes();
  expect(cardboard.errors).toEqual([]);
});

test("leaves Cardboard mode when the projection is turned off", async ({ cardboard }) => {
  await cardboard.open();
  const page = await cardboard.pageState();
  await cardboard.chooseAndEnter("180_LR");
  await cardboard.choose("NONE");
  await cardboard.poll(() => cardboard.presenting()).toBe(false);
  expect(await cardboard.pageState()).toEqual(page);

  await cardboard.chooseAndEnter("180_LR");
  await cardboard.expectBothEyes();
  expect(cardboard.errors).toEqual([]);
});

test("leaves Cardboard mode when the player goes away, and works in the next one", async ({ cardboard }) => {
  await cardboard.open();
  const page = await cardboard.pageState();
  await cardboard.chooseAndEnter("180_LR");
  await cardboard.page.evaluate(() => window.player.dispose());
  await cardboard.poll(() => cardboard.presenting()).toBe(false);
  expect(await cardboard.pageState()).toEqual(page);

  await cardboard.addPlayer();
  await cardboard.chooseAndEnter("180_LR");
  await cardboard.expectBothEyes();
  await cardboard.pressBackArrow();
  expect(await cardboard.pageState()).toEqual(page);
  expect(cardboard.errors).toEqual([]);
});

test("goes into Cardboard mode by itself only when a different kind of VR is chosen", async ({ cardboard }) => {
  await cardboard.open();
  await cardboard.chooseAndEnter("180_LR");
  await cardboard.pressBackArrow();
  await cardboard.setSource();
  await cardboard.choose("180_LR");
  await cardboard.wait(500);
  expect(await cardboard.presenting()).toBe(false);
  await cardboard.chooseAndEnter("360");
  expect(cardboard.errors).toEqual([]);
});

test("stays out of Cardboard mode when asked to", async ({ cardboard }) => {
  cardboard.settings = { stayOut: true };
  await cardboard.open();
  await cardboard.choose("180_LR");
  await cardboard.wait(500);
  expect(await cardboard.presenting()).toBe(false);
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

test("follows the head, and starts with the video straight ahead", async ({ cardboard }) => {
  await cardboard.open();
  // Turned as soon as it can be, as it's only recentred for so long
  const turned = cardboard.turnHead(120);
  await cardboard.chooseAndEnter("180_LR");
  await turned;
  // Once it's settled, and recentred for the last time
  await cardboard.wait(1400);
  expect(await cardboard.cameraFacing()).toEqual({ left: 0, up: 0 });
  await cardboard.turnHead(150, 20);
  expect(await cardboard.cameraFacing()).toEqual({ left: 30, up: 20 });

  await cardboard.setSource();
  await cardboard.poll(() => cardboard.showingOwnCanvas()).toBe(true);
  await cardboard.poll(() => cardboard.cameraFacing()).toEqual({ left: 30, up: 20 });
  expect(cardboard.errors).toEqual([]);
});

test("has the menu in front of the viewer after the view's been moved in the page", async ({ cardboard }, info) => {
  const { page } = cardboard;
  const camera = () =>
    page.evaluate(() => {
      type Place = { x: number; y: number; z: number };
      const { position, quaternion } = window.player.vr().camera as unknown as Record<"position" | "quaternion", Place>;
      const rounded = ({ x, y, z }: Place) => [x, y, z].map((part) => Math.round(part * 100) / 100 + 0);
      return { at: rounded(position), facing: rounded(quaternion) };
    });
  await cardboard.open();
  await cardboard.chooseAndEnter("360");
  await cardboard.wearHeadset();
  await cardboard.pressCardboardButton();
  await cardboard.poll(() => cardboard.presenting()).toBe(false);
  await cardboard.wait(500);

  const box = await page.locator(".video-js canvas").first().boundingBox();
  if (!box) throw new Error("There's no picture to drag");
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (const part of [0.1, 0.2, 0.3]) await page.mouse.move(x + box.width * part, y + box.height * part);
  await page.mouse.up();
  await cardboard.wait(300);
  const moved = await camera();
  expect(Math.hypot(...moved.at)).toBeGreaterThan(0.3);

  await cardboard.enter();
  await cardboard.wearHeadset();
  await cardboard.tap(0.3, 0.3);
  await cardboard.wait(300);
  expect((await camera()).at).toEqual([0, 0, 0]);
  await page.screenshot({ path: info.outputPath("menu.png") });
  await cardboard.stareAt("main", "Pause");
  expect(await page.evaluate(() => window.player.paused())).toBe(true);

  await cardboard.pressCardboardButton();
  await cardboard.poll(() => cardboard.presenting()).toBe(false);
  await cardboard.wait(300);
  // As it was left in the page
  expect((await camera()).at).toEqual(moved.at);
  expect(cardboard.errors).toEqual([]);
});

test("drags a 180° video by its edge, and not a 360° one", async ({ cardboard }) => {
  await cardboard.open();
  await cardboard.chooseAndEnter("180_LR");
  await cardboard.turnHead(0);
  await cardboard.wait(1400);
  // Not by way of 90, which would look like having been dragged if the last turn hadn't been drawn yet
  for (let left = 0; left <= 120; left += 40) await cardboard.turnHead(left);
  await cardboard.poll(async () => (await cardboard.cameraFacing()).left).toBe(90);

  await cardboard.choose("360");
  await cardboard.poll(() => cardboard.showingOwnCanvas()).toBe(true);
  await cardboard.poll(async () => (await cardboard.cameraFacing()).left).toBe(90);
  await cardboard.turnHead(160);
  await cardboard.poll(async () => (await cardboard.cameraFacing()).left).toBe(130);
  expect(cardboard.errors).toEqual([]);
});

const lenses = (cardboard: CardboardPage) =>
  cardboard.page.evaluate(() => {
    const { viewer, device } = window.player.vr().vrDisplay.deviceInfo_;
    const { widthMeters, bevelMeters } = device;
    return { viewer: viewer.id, apart: viewer.interLensDistance, width: widthMeters, bezel: bevelMeters };
  });

test("uses the lens distance setting, and remembers a viewer chosen from the gear", async ({ cardboard }) => {
  cardboard.settings = { lensDistance: 50 };
  await cardboard.open();
  await cardboard.chooseAndEnter("180_LR");
  expect(await lenses(cardboard)).toMatchObject({ viewer: "CardboardVrCustom", apart: 0.05, bezel: 0.003 });

  const pick = (label: string) =>
    cardboard.page.evaluate((label) => {
      const selector = window.player.vr().vrDisplay.viewerSelector_;
      selector.show(document.body);
      const choice = [...selector.dialog.querySelectorAll("label")].find((l) => l.textContent?.includes(label));
      const chosenBefore = selector.dialog.querySelector<HTMLInputElement>("input:checked")?.value;
      choice?.closest("div")?.querySelector("input")?.click();
      [...selector.dialog.querySelectorAll("button")].find((b) => b.textContent === "Save")?.click();
      return chosenBefore;
    }, label);
  expect(await pick("2014")).toBe("CardboardVrCustom");
  expect(await lenses(cardboard)).toMatchObject({ viewer: "CardboardV1" });
  // The library throws at the next page if this names a viewer it doesn't have
  expect(await cardboard.page.evaluate(() => localStorage.getItem("WEBVR_CARDBOARD_VIEWER"))).toBeNull();

  await cardboard.pressBackArrow();
  await cardboard.enter();
  expect(await lenses(cardboard)).toMatchObject({ viewer: "CardboardV1" });

  // A new lens distance is meant to be used
  cardboard.settings = { lensDistance: 60 };
  await cardboard.pressBackArrow();
  await cardboard.enter();
  await cardboard.poll(() => lenses(cardboard)).toMatchObject({ viewer: "CardboardVrCustom", apart: 0.06 });
  expect(cardboard.errors).toEqual([]);
});

test("lines the picture up with the lenses from the menu, and remembers it", async ({ cardboard }, info) => {
  cardboard.settings = { lensDistance: 60 };
  await cardboard.open();
  const saved: unknown[] = [];
  cardboard.page.on("request", (request) => {
    const { query = "", variables } = JSON.parse(request.postData() ?? "{}");
    if (query.includes("configurePlugin")) saved.push(variables.input);
  });
  await cardboard.chooseAndEnter("180_LR");
  await cardboard.wearHeadset();
  const before = await lenses(cardboard);
  await cardboard.tap(0.3, 0.3);
  await cardboard.tapTile("left", "main", "More");
  await cardboard.tapTile("left", "more", "Display settings");
  await cardboard.page.screenshot({ path: info.outputPath("before.png") });

  for (let i = 0; i < 3; i++) await cardboard.tapTile("right", "display", "Lenses further apart");
  expect(await lenses(cardboard)).toMatchObject({ viewer: "CardboardVrCustom", apart: 0.063 });
  await cardboard.poll(() => saved).toEqual([{ lensDistance: 63 }]);

  // Each tap only lands if the picture, the lens correction and what's tapped all go by the same size
  for (let i = 0; i < 10; i++) await cardboard.tapTile(i % 2 ? "left" : "right", "display", "Smaller picture");
  const smaller = await lenses(cardboard);
  expect(smaller.width).toBeCloseTo(before.width / 0.8, 4);
  expect(smaller).toMatchObject({ apart: 0.063, bezel: before.bezel });
  await cardboard.wait(200);
  await cardboard.page.screenshot({ path: info.outputPath("smaller.png") });

  await cardboard.pressBackArrow();
  cardboard.settings = { lensDistance: 63 };
  await cardboard.enter();
  expect(await lenses(cardboard)).toEqual(smaller);
  await cardboard.wearHeadset();
  await cardboard.tap(0.3, 0.3);
  await cardboard.tapTile("left", "main", "More");
  await cardboard.tapTile("left", "more", "Display settings");
  const fit = { lensesMm: 63, picturePercent: 80 };
  await cardboard.tapTile("left", "display", "Normal picture", { fit });
  expect((await lenses(cardboard)).width).toBeCloseTo(before.width, 4);
  expect(cardboard.errors).toEqual([]);
});

test("uses a standard Cardboard's lenses unless told otherwise", async ({ cardboard }) => {
  await cardboard.open();
  await cardboard.chooseAndEnter("180_LR");
  expect(await lenses(cardboard)).toMatchObject({ viewer: "CardboardV2", apart: 0.064 });
});

const UPRIGHT = { width: 393, height: 852 };
const SIDEWAYS = { width: 852, height: 393 };

test("turns the picture on an upright screen to suit how the phone's held", async ({ cardboard }, info) => {
  // Opened from the Home Screen, where the page starts below the status bar
  await cardboard.page.addInitScript(() => {
    Object.defineProperty(navigator, "standalone", { get: () => true });
    Object.defineProperty(screen, "height", { get: () => 852 });
  });
  await cardboard.page.setViewportSize({ width: 393, height: 793 });
  await cardboard.open();
  const page = await cardboard.pageState();
  const eyes = () => cardboard.coloursAt([0.5, 0.25], [0.5, 0.75]);
  await cardboard.chooseAndEnter("180_LR");
  // Its right side up, so the left eye is at its top
  await cardboard.holdPhone([-1, 0, 0], 1600);
  expect(await eyes()).toEqual(["red", "blue"]);
  expect(await cardboard.cameraUp()).toEqual([0, 1]);
  // As long as the whole screen, and with its end at the screen's, for the lenses to line up
  const box = await cardboard.page.locator("canvas").boundingBox();
  expect(box).toEqual({ x: 0, y: -59, width: 393, height: 852 });
  await cardboard.page.screenshot({ path: info.outputPath("clockwise.png") });
  // The gear is in the middle of the picture's bottom edge
  const choosing = () => cardboard.page.evaluate(() => window.player.vr().vrDisplay.viewerSelector_.dialog.isConnected);
  const gearShown = () =>
    cardboard.page.evaluate(() => window.player.vr().vrDisplay.viewerSelector_.dialog.getClientRects().length > 0);
  expect(await gearShown()).toBe(false);
  await cardboard.page.mouse.click(10, 367);
  expect(await choosing()).toBe(true);
  expect(await gearShown()).toBe(true);
  await cardboard.page.getByRole("button", { name: "Save" }).click();

  // Pointing straight up doesn't change anything, and neither does a moment the other way up
  await cardboard.holdPhone([0, 0, 1], 600);
  await cardboard.holdPhone([1, 0, 0], 500);
  expect(await eyes()).toEqual(["red", "blue"]);
  await cardboard.holdPhone([1, 0, 0], 2000);
  expect(await eyes()).toEqual(["blue", "red"]);
  await cardboard.page.screenshot({ path: info.outputPath("anticlockwise.png") });

  // The display's own back arrow is at the picture's top left
  await cardboard.page.mouse.click(10, 783);
  expect(await cardboard.presenting()).toBe(false);
  expect(await cardboard.pageState()).toEqual(page);
  expect(await cardboard.page.evaluate(() => document.documentElement.className)).not.toContain("upright");

  // It's remembered, until it's clear
  await cardboard.enter();
  await cardboard.holdPhone([1, 0, 0], 1600);
  expect(await eyes()).toEqual(["blue", "red"]);
  await cardboard.holdPhone([-1, 0, 0], 2200);
  expect(await eyes()).toEqual(["red", "blue"]);
  await cardboard.page.getByRole("button", { name: "Leave Cardboard mode" }).click();
  expect(await cardboard.presenting()).toBe(false);
  await expect(cardboard.page.getByRole("button", { name: "Leave Cardboard mode" })).toHaveCount(0);
  expect(cardboard.errors).toEqual([]);
});

test("follows the head the same way, whichever way the page is", async ({ cardboard: first }) => {
  const turned: { left: number; up: number }[] = [];
  const looked: { left: number; up: number }[] = [];
  for (const size of [SIDEWAYS, UPRIGHT]) {
    const cardboard = size === SIDEWAYS ? first : await first.inNewPage();
    await cardboard.page.setViewportSize(size);
    await cardboard.open();
    await cardboard.chooseAndEnter("180_LR");
    await cardboard.holdPhone([-1, 0, 0], 1600);
    expect(await cardboard.cameraFacing()).toEqual({ left: 0, up: 0 });
    expect(await cardboard.cameraUp()).toEqual([0, 1]);
    // Its right side is up, so turning about that is turning the head
    await cardboard.holdPhone([-1, 0, 0], 500, [60, 0, 0]);
    turned.push(await cardboard.cameraFacing());
    // Gravity goes towards its back as it points down
    await cardboard.holdPhone([-0.8, 0, -0.6], 1500);
    looked.push(await cardboard.cameraFacing());
    expect(cardboard.errors).toEqual([]);
  }
  for (const { left, up } of turned) {
    expect(left).toBeGreaterThan(20);
    expect(left).toBeLessThan(40);
    expect(Math.abs(up)).toBeLessThan(4);
  }
  for (const { up } of looked) expect(up).toBeLessThan(-15);
  expect(Math.abs((looked[0]?.up ?? 0) - (looked[1]?.up ?? 99))).toBeLessThan(5);
});

test("stays as it was when the page turns upright from pointing straight up", async ({ cardboard }) => {
  await cardboard.open();
  await cardboard.chooseAndEnter("180_LR");
  await cardboard.holdPhone([-1, 0, 0], 1600);
  await cardboard.turnPage(UPRIGHT);
  await cardboard.holdPhone([-1, 0, 0], 300);
  expect(await cardboard.coloursAt([0.5, 0.25], [0.5, 0.75])).toEqual(["red", "blue"]);
  expect(await cardboard.cameraFacing()).toEqual({ left: 0, up: 0 });
  expect(await cardboard.cameraUp()).toEqual([0, 1]);
  expect(cardboard.errors).toEqual([]);
});

test("shows an ordinary video on a big screen, chosen by staring at the menu", async ({ cardboard }, info) => {
  await cardboard.open();
  await cardboard.chooseAndEnter("180_LR");
  await cardboard.wearHeadset();
  await cardboard.flick(0, 20);
  await cardboard.page.screenshot({ path: info.outputPath("menu.png") });
  await cardboard.stareAt("main", "More");
  await cardboard.stareAt("more", "Video type");
  await cardboard.page.screenshot({ path: info.outputPath("kind.png") });
  // Its picture's only for looking at. It's above the name
  const middle: [number, number] = [-36, 3];
  await cardboard.moveHead({ to: middle, ms: 500 }, { to: middle, ms: 2500 });
  expect(await cardboard.showingOwnCanvas()).toBe(true);
  expect(await cardboard.page.evaluate(() => window.player.vr().currentProjection_)).toBe("180_LR");
  await cardboard.page.screenshot({ path: info.outputPath("looking.png") });
  await cardboard.stareAt("kind", "Big screen");
  await cardboard.poll(() => cardboard.showingOwnCanvas()).toBe(true);
  // It stays, in case that wasn't the right one
  await cardboard.stareAt("kind", "Close menu");
  await cardboard.moveHead({ to: [0, 0], ms: 300 });
  // Both halves of the video, in each eye
  await cardboard.poll(() => cardboard.colours(0.2, 0.3, 0.7, 0.8)).toEqual(["red", "blue", "red", "blue"]);
  await cardboard.page.screenshot({ path: info.outputPath("screen.png") });

  // Looking past its edge brings it along. This one's 80° wide, and its left half red
  await cardboard.moveHead({ to: [30, 0], ms: 1200 }, { to: [0, 0], ms: 1200 });
  expect((await cardboard.cameraFacing()).left).toBe(0);
  await cardboard.moveHead({ to: [70, 0], ms: 3000 }, { to: [70, 0], ms: 900 });
  expect(Math.abs((await cardboard.cameraFacing()).left - 40)).toBeLessThanOrEqual(1);
  await cardboard.page.screenshot({ path: info.outputPath("dragged.png") });
  await cardboard.moveHead({ to: [30, 0], ms: 1500 });
  expect(Math.abs((await cardboard.cameraFacing()).left)).toBeLessThanOrEqual(1);

  // It's only for VR. The page gets its ordinary video back
  await cardboard.pressBackArrow();
  await cardboard.poll(() => cardboard.page.evaluate(() => window.player.vr().currentProjection_)).toBe("NONE");
  expect(cardboard.errors).toEqual([]);
});

test("skips a minute with a flick, but not by looking around", { tag: "@once" }, async ({ cardboard }) => {
  await cardboard.open();
  await cardboard.chooseAndEnter("180_LR");
  // A video long enough to skip in
  await cardboard.page.evaluate(() => {
    let time = 600;
    Object.assign(window.player, {
      duration: () => 3600,
      currentTime: (to?: number) => {
        time = to ?? time;
        return time;
      },
    });
  });
  await cardboard.wearHeadset();
  const time = () => cardboard.page.evaluate(() => window.player.currentTime());
  await cardboard.moveHead({ to: [40, 0], ms: 700 }, { to: [0, 0], ms: 900 });
  expect(await time()).toBe(600);
  await cardboard.flick(-25);
  expect(await time()).toBe(660);
  await cardboard.flick(-25);
  expect(await time()).toBe(720);
  await cardboard.flick(25);
  expect(await time()).toBe(660);
  expect(cardboard.errors).toEqual([]);
});

test("pauses, and closes the menu by looking away", { tag: "@once" }, async ({ cardboard }, info) => {
  await cardboard.open();
  await cardboard.chooseAndEnter("180_LR");
  await cardboard.wearHeadset();
  await cardboard.flick(0, -20);
  await cardboard.stareAt("main", "Pause", {}, 400);
  await cardboard.page.screenshot({ path: info.outputPath("staring.png") });
  await cardboard.keepStill(900);
  expect(await cardboard.page.evaluate(() => window.player.paused())).toBe(true);
  // Staring on doesn't press Play, which has taken its place
  const played = await cardboard.page.evaluateHandle(() => {
    const count = { times: 0 };
    window.player.on("play", () => count.times++);
    return count;
  });
  await cardboard.keepStill(1500);
  expect(await played.evaluate((count) => count.times)).toBe(0);
  expect(await cardboard.page.evaluate(() => window.player.paused())).toBe(true);
  await cardboard.moveHead({ to: [70, 0], ms: 500 }, { to: [70, 0], ms: 900 }, { to: [0, 0], ms: 500 });
  // Were it still open, this would press Play
  await cardboard.stareAt("main", "Pause");
  expect(await cardboard.page.evaluate(() => window.player.paused())).toBe(true);
  expect(cardboard.errors).toEqual([]);
});

test("closes the menu with its close button", { tag: "@once" }, async ({ cardboard }, info) => {
  await cardboard.open();
  await cardboard.chooseAndEnter("180_LR");
  await cardboard.wearHeadset();
  await cardboard.flick(0, 20);
  expect(await cardboard.menuIsShowing()).toBe(true);
  await cardboard.stareAt("main", "Close menu", {}, 300);
  await cardboard.page.screenshot({ path: info.outputPath("closing.png") });
  await cardboard.keepStill(900);
  expect(await cardboard.menuIsShowing()).toBe(false);
  await cardboard.stareAt("main", "Pause");
  expect(await cardboard.page.evaluate(() => window.player.paused())).toBe(false);
  expect(cardboard.errors).toEqual([]);
});

/** Whether it's going faster than it plays, by playing fast or by jumping along */
const winding = (cardboard: CardboardPage) =>
  cardboard.page.evaluate(() => window.player.playbackRate() > 1 || window.player.paused());

test("rewinds and goes forward by looking to the side", { tag: "@once" }, async ({ cardboard }, info) => {
  cardboard.source = "ordinary.webm";
  await cardboard.open();
  await cardboard.chooseAndEnter("180_LR");
  await cardboard.wearHeadset();
  const time = () => cardboard.page.evaluate(() => window.player.currentTime());
  await cardboard.flick(0, 20);
  await cardboard.stareAt("main", "Fast / rewind");
  // Looking on at the button for it, off to the left, doesn't start it rewinding
  await cardboard.keepStill(600);
  expect(await cardboard.page.evaluate(() => window.player.paused())).toBe(false);
  const started = await time();
  await cardboard.moveHead({ to: [0, 0], ms: 400 }, { to: [-22, 0], ms: 300 }, { to: [-22, 0], ms: 500 });
  await cardboard.poll(() => winding(cardboard)).toBe(true);
  await cardboard.poll(time).toBeGreaterThan(started + 4);
  // The view stays where it was
  expect((await cardboard.cameraFacing()).left).toBe(0);
  await cardboard.page.screenshot({ path: info.outputPath("wind.png") });
  // It goes on winding until the head's back in the middle
  await cardboard.moveHead({ to: [0, 0], ms: 300 });
  const furthest = await time();
  await cardboard.moveHead({ to: [22, 0], ms: 300 });
  await cardboard.poll(time).toBeLessThan(furthest - 2);
  await cardboard.moveHead({ to: [0, 0], ms: 300 }, { to: [0, 0], ms: 500 });
  await cardboard.flick(0, 20);
  expect(await cardboard.page.evaluate(() => window.player.paused())).toBe(false);
  await cardboard.moveHead({ to: [20, 0], ms: 900 });
  expect((await cardboard.cameraFacing()).left).toBe(20);
  expect(cardboard.errors).toEqual([]);
});

test("keeps the view still while winding with the head tilted down", { tag: "@once" }, async ({ cardboard }) => {
  cardboard.source = "ordinary.webm";
  await cardboard.open();
  await cardboard.chooseAndEnter("360");
  await cardboard.wearHeadset();
  await cardboard.moveHead({ to: [0, -25], ms: 800 }, { to: [0, -25], ms: 500 });
  await cardboard.moveHead({ to: [0, -5], ms: 180 }, { to: [0, -25], ms: 180 }, { to: [0, -25], ms: 400 });
  await cardboard.stareAt("main", "Fast / rewind", {}, 1300, -25);
  await cardboard.moveHead({ to: [0, -25], ms: 400 }, { to: [0, -25], ms: 500 });
  const before = await cardboard.cameraFacing();
  const time = () => cardboard.page.evaluate(() => window.player.currentTime());
  const started = await time();
  await cardboard.moveHead({ to: [-35, -25], ms: 500 }, { to: [-35, -25], ms: 1000 });
  await cardboard.poll(() => winding(cardboard)).toBe(true);
  await cardboard.poll(time).toBeGreaterThan(started + 2.5);
  const after = await cardboard.cameraFacing();
  expect(Math.abs(after.left - before.left)).toBeLessThanOrEqual(1);
  expect(Math.abs(after.up - before.up)).toBeLessThanOrEqual(1);
  expect(cardboard.errors).toEqual([]);
});

test("rewinds and goes forward with a gamepad", { tag: "@once" }, async ({ cardboard }, info) => {
  cardboard.source = "ordinary.webm";
  await cardboard.open();
  await cardboard.chooseAndEnter("180_LR");
  const time = () => cardboard.page.evaluate(() => window.player.currentTime());
  await cardboard.pushStick(0.6, 0);
  await cardboard.poll(time).toBeGreaterThan(10);
  await cardboard.page.screenshot({ path: info.outputPath("gamepad.png") });
  await cardboard.pushStick(-1, 0);
  await cardboard.poll(time).toBeLessThan(2);
  await cardboard.pushStick(0.05, 0);
  await cardboard.poll(() => cardboard.page.evaluate(() => window.player.paused())).toBe(false);
  expect(cardboard.errors).toEqual([]);
});

test("jumps to a place on the timeline", { tag: "@once" }, async ({ cardboard }, info) => {
  cardboard.source = "ordinary.webm";
  await cardboard.open();
  await cardboard.chooseAndEnter("180_LR");
  await cardboard.wearHeadset();
  await cardboard.flick(0, 20);
  await cardboard.stareAt("main", "Timeline", {}, 800);
  await cardboard.page.screenshot({ path: info.outputPath("aiming.png") });
  // It plays on from there, for who knows how long before it's asked
  const jumped = await cardboard.page.evaluateHandle(() => {
    const to: number[] = [];
    window.player.on("seeking", () => to.push(window.player.currentTime()));
    return to;
  });
  await cardboard.keepStill(900);
  await cardboard.poll(() => jumped.evaluate((to) => to.length)).toBeGreaterThan(0);
  const time = await jumped.evaluate((to) => to[0]);
  expect(time).toBeGreaterThan(19);
  expect(time).toBeLessThan(22);
  // Only the timeline's left, and the ways out of it
  await cardboard.page.screenshot({ path: info.outputPath("timeline.png") });
  await cardboard.stareAt("timeline", "Back");
  await cardboard.stareAt("main", "Pause");
  expect(await cardboard.page.evaluate(() => window.player.paused())).toBe(true);
  expect(cardboard.errors).toEqual([]);
});

test("goes to the next and previous markers, and says what they are", { tag: "@once" }, async ({ cardboard }, info) => {
  await cardboard.open();
  await cardboard.chooseAndEnter("180_LR");
  const marker = (seconds: number, title: string, name = "Place") => ({ seconds, title, primary_tag: { name } });
  await cardboard.page.route("**/graphql", (route) =>
    route.fulfill({
      json: {
        data: {
          findScene: {
            id: "1",
            files: [],
            paths: { sprite: null, vtt: null },
            scene_markers: [
              marker(1810, "Stars"),
              marker(900, "", "Sunset"),
              marker(700, "Lake"),
              marker(701, "Boat"),
              marker(701, "Lake"),
            ],
          },
        },
      },
    }),
  );
  await cardboard.page.evaluate(() => {
    const video = document.querySelector("video") as HTMLVideoElement;
    Object.defineProperty(video, "currentSrc", { value: `${location.origin}/scene/1/stream` });
    let time = 600;
    Object.assign(window.player, {
      duration: () => 3600,
      currentTime: (to?: number) => {
        time = to ?? time;
        return time;
      },
    });
  });
  const time = () => cardboard.page.evaluate(() => window.player.currentTime());
  await cardboard.wearHeadset();
  const has = { hasMarkers: true, nextMarker: true, previousMarker: true };
  await cardboard.untilAnswered("scene_markers", () => cardboard.tap(0.3, 0.3));
  await cardboard.page.screenshot({ path: info.outputPath("first.png") });
  // There isn't one yet, so it's greyed out
  await cardboard.tapTile("left", "main", "Previous marker", has);
  expect(await time()).toBe(600);
  await cardboard.tapTile("left", "main", "Next marker", has);
  expect(await time()).toBe(700);
  await cardboard.wait(200);
  await cardboard.page.screenshot({ path: info.outputPath("names.png") });
  await cardboard.tapTile("right", "main", "Next marker", has);
  expect(await time()).toBe(900);
  await cardboard.tapTile("right", "main", "Next marker", has);
  expect(await time()).toBe(1810);
  await cardboard.tapTile("right", "main", "Next marker", has);
  expect(await time()).toBe(1810);
  await cardboard.tapTile("left", "main", "Previous marker", has);
  expect(await time()).toBe(900);

  // They're on the timeline too. The one at 1810 s is as good as in its middle
  await cardboard.stareAt("main", "Timeline", has, 300);
  await cardboard.page.screenshot({ path: info.outputPath("on-timeline.png") });
  await cardboard.keepStill(1300);
  expect(await time()).toBe(1810);
  expect(cardboard.errors).toEqual([]);
});

/** A video long enough to skip in, 10 minutes into its hour */
async function inLongVideo(cardboard: CardboardPage): Promise<() => Promise<number>> {
  await cardboard.open();
  await cardboard.chooseAndEnter("180_LR");
  await cardboard.page.evaluate(() => {
    let time = 600;
    Object.assign(window.player, {
      duration: () => 3600,
      currentTime: (to?: number) => {
        time = to ?? time;
        return time;
      },
    });
  });
  await cardboard.wearHeadset();
  return () => cardboard.page.evaluate(() => window.player.currentTime());
}
/** The timeline's this much higher than in the menu after skipping */
const HIGHER = 8;

test("shows the timeline for a while after skipping", { tag: "@once" }, async ({ cardboard }, info) => {
  const time = await inLongVideo(cardboard);
  await cardboard.flick(-25);
  expect(await cardboard.menuIsShowing()).toBe(true);
  await cardboard.page.screenshot({ path: info.outputPath("skipped.png") });
  await cardboard.keepStill(3200);
  expect(await cardboard.menuIsShowing()).toBe(false);
  await cardboard.stareAt("kept", "Timeline", {}, 1800, HIGHER);
  expect(await time()).toBe(660);
  expect(cardboard.errors).toEqual([]);
});

/** How solid the menu or the timeline is, from 0 to 1 */
const menuOpacity = (page: Page) =>
  page.evaluate(() => {
    type Hung = { renderOrder: number; visible: boolean; material: { opacity: number } };
    const { scene } = window.player.vr() as unknown as { scene: { children: Hung[] } };
    return scene.children.find(({ renderOrder, visible }) => renderOrder === 10 && visible)?.material.opacity;
  });

test(
  "keeps the timeline once it's been looked at, until it's hidden",
  { tag: "@once" },
  async ({ cardboard }, info) => {
    const time = await inLongVideo(cardboard);
    await cardboard.flick(-25);
    expect(await menuOpacity(cardboard.page)).toBe(0.5);
    await cardboard.page.screenshot({ path: info.outputPath("see-through.png") });
    // It's solid while it's looked at
    await cardboard.stareAt("kept", "Timeline", {}, 300, HIGHER);
    expect(await menuOpacity(cardboard.page)).toBe(1);
    await cardboard.moveHead({ to: [0, 0], ms: 250 }, { to: [0, 0], ms: 1000 });
    expect(await menuOpacity(cardboard.page)).toBe(0.5);
    // And for good once it's been used
    await cardboard.stareAt("kept", "Timeline", {}, 1500, HIGHER);
    expect(Math.abs((await time()) - 1800)).toBeLessThan(40);
    await cardboard.page.screenshot({ path: info.outputPath("kept.png") });
    // Looking back up isn't a nod, and it stays however long that is
    await cardboard.moveHead({ to: [0, 0], ms: 250 }, { to: [0, 0], ms: 3200 });
    expect(await menuOpacity(cardboard.page)).toBe(1);
    await cardboard.page.screenshot({ path: info.outputPath("still-there.png") });
    const before = await time();
    await cardboard.flick(-25);
    expect(await time()).toBe(before + 60);

    await cardboard.stareAt("kept", "Hide timeline", {}, 1200, HIGHER);
    await cardboard.page.screenshot({ path: info.outputPath("hidden.png") });
    await cardboard.stareAt("kept", "Timeline", {}, 1500, HIGHER);
    expect(await time()).toBe(before + 60);
    expect(cardboard.errors).toEqual([]);
  },
);

for (const [way, size] of [
  ["sideways", SIDEWAYS],
  ["upright", UPRIGHT],
] as const) {
  test(`opens the menu with a tap, and chooses what's tapped, with the page ${way}`, async ({ cardboard }, info) => {
    cardboard.source = "ordinary.webm";
    await cardboard.page.setViewportSize(size);
    await cardboard.open();
    await cardboard.chooseAndEnter("180_LR");
    await cardboard.holdPhone([-1, 0, 0], 1600);
    const paused = () => cardboard.page.evaluate(() => window.player.paused());
    await cardboard.tap(0.3, 0.3);
    expect(await paused()).toBe(false);
    await cardboard.page.screenshot({ path: info.outputPath("menu.png") });
    await cardboard.tapTile("left", "main", "Pause");
    expect(await paused()).toBe(true);
    await cardboard.tapTile("right", "main", "Play", { paused: true });
    expect(await paused()).toBe(false);

    await cardboard.tapTile("right", "main", "More");
    await cardboard.page.screenshot({ path: info.outputPath("more.png") });
    await cardboard.tapTile("left", "more", "Back");
    await cardboard.tapTile("left", "main", "Timeline");
    await cardboard.page.screenshot({ path: info.outputPath("timeline.png") });
    // Away from the menu closes it, so the next one opens it again
    await cardboard.tap(0.02, 0.5);
    await cardboard.tap(0.3, 0.3);
    await cardboard.tapTile("right", "main", "Pause");
    expect(await paused()).toBe(true);
    await cardboard.tapTile("right", "main", "Exit VR", { paused: true });
    await cardboard.poll(() => cardboard.presenting()).toBe(false);
    expect(cardboard.errors).toEqual([]);
  });
}

test("turns the menu and the timeline as the phone's spun", { tag: "@once" }, async ({ cardboard }, info) => {
  const time = await inLongVideo(cardboard);
  const paused = () => cardboard.page.evaluate(() => window.player.paused());
  await cardboard.flick(0, 20);
  await cardboard.spinPhone(70);
  // At once, and not after catching up
  await cardboard.wait(0);
  await cardboard.page.screenshot({ path: info.outputPath("menu.png") });
  // It's where it would be if the phone hadn't been spun
  await cardboard.tapTile("left", "main", "Unmute");
  expect(await cardboard.page.evaluate(() => window.player.muted())).toBe(false);
  await cardboard.spinPhone(-40);
  await cardboard.wait(0);
  await cardboard.tapTile("right", "main", "Pause");
  expect(await paused()).toBe(true);
  await cardboard.tapTile("right", "main", "Timeline");
  expect(Math.abs((await time()) - 1800)).toBeLessThan(40);
  await cardboard.wait(300);
  await cardboard.page.screenshot({ path: info.outputPath("timeline.png") });
  expect(cardboard.errors).toEqual([]);
});

test(
  "exits from the menu, and has no head controls when they're turned off",
  { tag: "@once" },
  async ({ cardboard }, info) => {
    await cardboard.open();
    await cardboard.chooseAndEnter("180_LR");
    await cardboard.wearHeadset();
    await cardboard.flick(0, 20);
    await cardboard.stareAt("main", "Exit VR", {}, 300);
    await cardboard.page.screenshot({ path: info.outputPath("exit.png") });
    await cardboard.keepStill(900);
    expect(await cardboard.presenting()).toBe(false);

    cardboard.settings = { noHeadControls: true };
    await cardboard.enter();
    await cardboard.wearHeadset();
    await cardboard.flick(0, 20);
    await cardboard.stareAt("main", "Pause");
    expect(await cardboard.page.evaluate(() => window.player.paused())).toBe(false);
    expect(cardboard.errors).toEqual([]);
  },
);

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

/** Stash's list of what's in the queue, whose links say which was clicked */
async function addQueue({ page }: CardboardPage, count: number): Promise<void> {
  await page.evaluate((count) => {
    const list = document.createElement("div");
    list.id = "queue-content";
    list.style.display = "none";
    const items = Array.from({ length: count }, (_, i) => {
      const link = `<a href="#${i + 1}"><span class="queue-scene-title">Video ${i + 1}</span></a>`;
      return `<li class="${i ? "" : "current"}">${link}</li>`;
    });
    list.innerHTML = `<ol start="1">${items.join("")}</ol>`;
    document.body.append(list);
  }, count);
}

test(
  "scrolls the queue by looking below its middle, which the view follows only so far",
  { tag: "@once" },
  async ({ cardboard }, info) => {
    await cardboard.open();
    await addQueue(cardboard, 200);
    await cardboard.chooseAndEnter("360");
    await cardboard.wearHeadset();
    await cardboard.tap(0.3, 0.3);
    await cardboard.tapTile("left", "main", "More");
    // Its middle is where the menu's was, and not where this is
    await cardboard.stareAt("more", "Queue", { hasQueue: true });
    await cardboard.page.screenshot({ path: info.outputPath("queue.png") });
    await cardboard.moveHead({ to: [0, 17], ms: 400 }, { to: [0, 17], ms: 300 });
    expect((await cardboard.cameraFacing()).up).toBe(17);
    // The middle stays still, to choose from
    await cardboard.moveHead({ to: [0, -17], ms: 600 }, { to: [0, -17], ms: 300 });
    expect((await cardboard.cameraFacing()).up).toBe(-17);

    await cardboard.moveHead({ to: [0, -38], ms: 600 }, { to: [0, -38], ms: 3000 });
    const { up } = await cardboard.cameraFacing();
    expect(up).toBeLessThan(-20);
    expect(up).toBeGreaterThan(-24);
    await cardboard.page.screenshot({ path: info.outputPath("scrolling.png") });

    await cardboard.moveHead({ to: [0, 0], ms: 500 }, { to: [0, 0], ms: 400 });
    expect((await cardboard.cameraFacing()).up).toBe(0);
    await cardboard.page.screenshot({ path: info.outputPath("after.png") });
    await cardboard.keepStill(1000);
    const numberChosen = () => cardboard.page.evaluate(() => Number(location.hash.slice(1)));
    // It may have stopped with the gap between two of them in the middle
    if (!(await numberChosen())) await cardboard.moveHead({ to: [0, 2], ms: 200 }, { to: [0, 2], ms: 1300 });
    const chosen = await numberChosen();
    expect(chosen).toBeGreaterThan(5);
    expect(chosen).toBeLessThan(30);
    expect(cardboard.errors).toEqual([]);
  },
);

test("browses videos, and chooses one by staring at it for longer", { tag: "@once" }, async ({ cardboard }, info) => {
  await cardboard.open();
  const { page } = cardboard;
  await page.route("**/graphql", (route) => {
    const { query, variables } = route.request().postDataJSON();
    if (query.includes("findTags")) {
      return route.fulfill({ json: { data: { findTags: { tags: [{ id: "9", name: "VR" }] } } } });
    }
    if (!query.includes("findScenes(")) {
      return route.fulfill({ json: { data: { configuration: { ui: { vrTag: "VR" }, plugins: {} } } } });
    }
    const first = (variables.filter.page - 1) * 40 + 1;
    const scenes = Array.from({ length: 40 }, (_, i) => ({
      id: `${first + i}`,
      title: `Video ${first + i}${i % 3 ? "" : ", with a name that is too long to fit below its picture"}`,
      files: [{ basename: "", duration: 60 * (first + i) }],
      paths: { screenshot: `/covers/${first + i}` },
      tags: [{ id: "9" }],
    }));
    return route.fulfill({ json: { data: { findScenes: { count: 1000, scenes } } } });
  });
  // The second has a picture for each eye, and the others are all one
  await page.route("**/covers/*", (route) => {
    const both = route.request().url().endsWith("/2");
    const image = new PNG({ width: 600, height: both ? 300 : 338 });
    for (let i = 0; i < image.width * image.height; i++) {
      const [x, y] = [i % image.width, Math.floor(i / image.width)];
      const part = both ? (x % 300) / 300 : x / 600;
      // Nothing like its top in its bottom half, or it could be one that has an eye's picture in each of those
      const shade = 255 * (y < image.height / 2 ? part : 1 - part);
      image.data.set([shade, shade, both && x >= 300 ? 255 : 0, 255], i * 4);
    }
    return route.fulfill({ contentType: "image/png", body: PNG.sync.write(image) });
  });
  await cardboard.chooseAndEnter("360");
  await cardboard.wearHeadset();
  await cardboard.tap(0.3, 0.3);
  await cardboard.tapTile("left", "main", "More");
  await cardboard.untilAnswered("findScenes(", () => cardboard.tapTile("left", "more", "Browse"));
  await cardboard.wait(1000);
  await page.screenshot({ path: info.outputPath("browse.png") });

  const items = [1, 2, 3, 4].map((id) => ({ id: `${id}`, title: `Video ${id}`, vr: true }));
  const browse = { items, from: 0, offset: 0 };
  await cardboard.stareAt("browse", "Video 2", { browse }, 1400);
  expect(new URL(page.url()).pathname).toBe("/");
  await page.screenshot({ path: info.outputPath("staring.png") });
  await cardboard.keepStill(1000);
  expect(new URL(page.url()).pathname).toBe("/scenes/2");
  expect(cardboard.errors).toEqual([]);
});

test("shows half a sphere with one picture, when that's chosen", async ({ cardboard }, info) => {
  const { page } = cardboard;
  await cardboard.open();
  await cardboard.chooseAndEnter("180_LR");
  await cardboard.wearHeadset();
  const acrossBothEyes = () => cardboard.coloursAt([0.15, 0.5], [0.4, 0.5], [0.6, 0.5], [0.85, 0.5]);
  await cardboard.tap(0.3, 0.3);
  await cardboard.tapTile("left", "main", "More");
  await cardboard.tapTile("left", "more", "Video type");
  await page.screenshot({ path: info.outputPath("types.png") });
  await cardboard.tapTile("left", "kind", "180°");
  await cardboard.wait(300);
  // It was 180° already, for each eye
  await cardboard.tapTile("left", "kind", "Same for both");
  await cardboard.poll(() => page.evaluate(() => window.player.vr().currentProjection_)).toBe("360");
  await cardboard.wait(300);
  await page.screenshot({ path: info.outputPath("mono-types.png") });
  await cardboard.tapTile("left", "kind", "Close menu");
  await cardboard.poll(acrossBothEyes).toEqual(["red", "blue", "red", "blue"]);
  await page.screenshot({ path: info.outputPath("half.png") });
  await cardboard.moveHead({ to: [0, 0], ms: 300 });
  await cardboard.tap(0.3, 0.3);
  await cardboard.tapTile("left", "main", "More");
  await cardboard.tapTile("left", "more", "Video type");
  await cardboard.tapTile("left", "kind", "Fisheye");
  await cardboard.wait(300);
  await cardboard.tapTile("left", "kind", "Close menu");
  await cardboard.poll(acrossBothEyes).toEqual(["red", "blue", "red", "blue"]);
  await page.screenshot({ path: info.outputPath("fisheye.png") });

  // And with a picture for each eye, which the library has no fisheye or big screen for. Its left half is red
  for (const shape of ["Fisheye", "Big screen"]) {
    await cardboard.tap(0.3, 0.3);
    await cardboard.tapTile("left", "main", "More");
    await cardboard.tapTile("left", "more", "Video type");
    await cardboard.tapTile("left", "kind", shape);
    await cardboard.wait(300);
    await cardboard.tapTile("left", "kind", "Side by side");
    await cardboard.wait(300);
    await cardboard.tapTile("left", "kind", "Close menu");
    await cardboard.poll(acrossBothEyes).toEqual(["red", "red", "blue", "blue"]);
    await page.screenshot({ path: info.outputPath(`${shape} side by side.png`) });
  }
  expect(cardboard.errors).toEqual([]);
});

/** How far away the menu is, in metres */
const menuDistance = (page: Page) =>
  page.evaluate(() => {
    type Hung = { renderOrder: number; position: { length(): number } };
    const { scene } = window.player.vr() as unknown as { scene: { children: Hung[] } };
    return scene.children.find(({ renderOrder }) => renderOrder === 10)?.position.length();
  });

test("puts the menu just in front of what it's over in a 3D video", async ({ cardboard }, info) => {
  cardboard.source = "depth.webm";
  const { page } = cardboard;
  await cardboard.open();
  await cardboard.chooseAndEnter("180_LR");
  await cardboard.wearHeadset();
  // There has to be a frame to measure, which there isn't for a moment as it loads or starts again
  await page.evaluate(() => (window.player as unknown as { pause(): void }).pause());
  await page.waitForFunction(() => {
    const video = document.querySelector("video");
    return !!video && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && !video.seeking;
  });
  // What's ahead is a degree apart
  await cardboard.tap(0.3, 0.3);
  expect(await menuDistance(page)).toBeCloseTo(0.064 / (1.3 * (Math.PI / 180)), 0);
  await page.screenshot({ path: info.outputPath("far.png") });
  await cardboard.tapTile("left", "main", "Close menu");
  // And there's something on the left that's four
  await cardboard.moveHead({ to: [40, 0], ms: 1500 }, { to: [40, 0], ms: 300 });
  await cardboard.tap(0.3, 0.3);
  expect(await menuDistance(page)).toBeCloseTo(0.064 / (4.3 * (Math.PI / 180)), 1);
  await cardboard.wait(400);
  await page.screenshot({ path: info.outputPath("near.png") });
  expect(cardboard.errors).toEqual([]);
});

test("shows that the video's loading, if that takes a while", async ({ cardboard }, info) => {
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
  await page.screenshot({ path: info.outputPath("spinner.png") });
  // The menu's there instead
  await cardboard.tap(0.3, 0.3);
  expect(await spinner()).toBe(false);
  await cardboard.tapTile("left", "main", "Close menu");
  await cardboard.wait(50);
  expect(await spinner()).toBe(true);
  await loads(4);
  await cardboard.wait(50);
  expect(await spinner()).toBe(false);
  expect(cardboard.errors).toEqual([]);
});

test("shows what's at each place on the timeline, and a marker's own picture if there is one", async ({
  cardboard,
}, info) => {
  const { page } = cardboard;
  await cardboard.open();
  await cardboard.chooseAndEnter("360");
  const plain = (width: number, height: number, colour: [number, number, number]) => {
    const image = new PNG({ width, height });
    for (let i = 0; i < width * height; i++) image.data.set([...colour, 255], i * 4);
    return PNG.sync.write(image);
  };
  await page.route("**/sprite.jpg", (route) =>
    route.fulfill({ contentType: "image/png", body: plain(160, 90, [0, 200, 0]) }),
  );
  await page.route("**/sprite.vtt", (route) =>
    route.fulfill({ body: "WEBVTT\n\n00:00:00.000 --> 01:00:00.000\nsprite.jpg#xywh=0,0,160,90\n" }),
  );
  // What it is doesn't matter to the browser. Stash's stand-in for one it hasn't made is the only PNG
  await page.route("**/marker/*", (route) => {
    const made = route.request().url().endsWith("/1");
    const colour: [number, number, number] = made ? [200, 200, 0] : [200, 0, 200];
    return route.fulfill({ contentType: made ? "image/jpeg" : "image/png", body: plain(320, 180, colour) });
  });
  await page.route("**/graphql", (route) =>
    route.fulfill({
      json: {
        data: {
          findScene: {
            id: "1",
            files: [],
            paths: { sprite: "/sprite.jpg", vtt: "/sprite.vtt" },
            scene_markers: [
              { seconds: 1800, title: "Stars", screenshot: "/marker/1" },
              { seconds: 2700, title: "Sunset", screenshot: "/marker/2" },
            ],
          },
        },
      },
    }),
  );
  await page.evaluate(() => {
    const video = document.querySelector("video") as HTMLVideoElement;
    Object.defineProperty(video, "currentSrc", { value: `${location.origin}/scene/1/stream` });
    Object.assign(window.player, { duration: () => 3600, currentTime: () => 600 });
  });
  await cardboard.wearHeadset();
  await cardboard.untilAnswered("scene_markers", () => cardboard.tap(0.3, 0.3));
  /** How many of the left eye's pixels are this colour, out of a thousand */
  const shown = async (red: number, green: number, blue: number) => {
    const { data, width, height } = PNG.sync.read(await page.screenshot());
    let found = 0;
    for (let i = 0; i < width * height; i++) {
      if (i % width > width / 2) continue;
      const near = (at: number, wanted: number) => Math.abs((data[i * 4 + at] ?? 0) - wanted) < 12;
      if (near(0, red) && near(1, green) && near(2, blue)) found++;
    }
    return (found / (width * height)) * 2000;
  };
  const has = { hasMarkers: true, nextMarker: true };
  // The one in the middle has its own, and the next only has Stash's stand-in, so it's the closest small frame
  await cardboard.stareAt("main", "Timeline", has, 600);
  await page.screenshot({ path: info.outputPath("own.png") });
  expect(await shown(200, 200, 0)).toBeGreaterThan(5);
  expect(await shown(0, 200, 0)).toBe(0);
  const { left, up } = await cardboard.cameraFacing();
  const quarter = (Math.atan((860 / 4 / 640) * Math.tan(Math.PI / 6)) * 180) / Math.PI;
  await cardboard.moveHead({ to: [left - quarter, up], ms: 400 }, { to: [left - quarter, up], ms: 600 });
  await page.screenshot({ path: info.outputPath("sprite.png") });
  expect(await shown(0, 200, 0)).toBeGreaterThan(5);
  expect(await shown(200, 0, 200)).toBe(0);
  expect(cardboard.errors).toEqual([]);
});

test(
  "shows where the viewer's looking once they move after skipping, until the timeline goes",
  { tag: "@once" },
  async ({ cardboard }, info) => {
    await inLongVideo(cardboard);
    const pointing = () =>
      cardboard.page.evaluate(() => {
        type Hung = { renderOrder: number; visible: boolean };
        const { scene } = window.player.vr() as unknown as { scene: { children: Hung[] } };
        return scene.children.find(({ renderOrder }) => renderOrder === 12)?.visible;
      });
    await cardboard.flick(-25);
    expect(await pointing()).toBe(false);
    await cardboard.moveHead({ to: [6, 0], ms: 400 });
    expect(await pointing()).toBe(true);
    await cardboard.page.screenshot({ path: info.outputPath("pointing.png") });
    await cardboard.moveHead({ to: [0, 0], ms: 400 });
    expect(await pointing()).toBe(true);
    await cardboard.keepStill(3000);
    expect(await pointing()).toBe(false);
    expect(cardboard.errors).toEqual([]);
  },
);

test("draws the whole menu however close it is, and whichever way the head's turned", async ({ cardboard }, info) => {
  const { page } = cardboard;
  await cardboard.open();
  await cardboard.chooseAndEnter("360");
  await cardboard.wearHeadset();
  await cardboard.tap(0.3, 0.3);
  /** How much of it is the close button, which is the only thing that's white */
  const white = async () => {
    const { data } = PNG.sync.read(await page.screenshot());
    let found = 0;
    for (let i = 0; i < data.length; i += 4) if (Math.min(...data.subarray(i, i + 3)) > 230) found++;
    return found;
  };
  await cardboard.wait(400);
  const before = await white();
  // As it would be for something in a video that's a quarter as far away
  await page.evaluate(() => {
    type Vector = { set(x: number, y: number, z: number): void };
    type Hung = { renderOrder: number; visible: boolean; position: Vector; scale: Vector };
    const { scene } = window.player.vr() as unknown as { scene: { children: Hung[] } };
    const menu = scene.children.find(({ renderOrder, visible }) => renderOrder === 10 && visible);
    for (const vector of [menu?.position, menu?.scale]) {
      if (!vector) throw new Error("There's no menu");
      const set = vector.set.bind(vector);
      vector.set = (x, y, z) => set(x / 4, y / 4, z / 4);
    }
  });
  await cardboard.wait(100);
  expect(await menuDistance(page)).toBeLessThan(0.45);
  await cardboard.moveHead({ to: [15, 0], ms: 400 });
  await page.screenshot({ path: info.outputPath("close.png") });
  expect(await white()).toBeGreaterThan(before * 0.9);
  expect(cardboard.errors).toEqual([]);
});
