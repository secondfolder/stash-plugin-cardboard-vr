import { expect, test } from "./fixtures.ts";
import { SIDEWAYS, UPRIGHT } from "./helpers.ts";

test("follows the head, and starts with the video straight ahead", async ({ cardboard }) => {
  await cardboard.open();
  const turned = cardboard.turnHead(120);
  await cardboard.chooseAndEnter("180_LR");
  await turned;
  // It's still being put where it'll stay
  await cardboard.wait(300);
  await cardboard.turnHead(100);
  // Once it's settled, and recentred for the last time
  await cardboard.wait(1400);
  expect(await cardboard.cameraFacing()).toEqual({ left: 0, up: 0 });
  await cardboard.turnHead(130, 20);
  expect(await cardboard.cameraFacing()).toEqual({ left: 30, up: 20 });

  await cardboard.setSource();
  await cardboard.poll(() => cardboard.showingOwnCanvas()).toBe(true);
  await cardboard.poll(() => cardboard.cameraFacing()).toEqual({ left: 30, up: 20 });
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

test("turns the picture on an upright screen to suit how the phone's held", async ({ cardboard }) => {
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
  await cardboard.picture("clockwise");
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
  await cardboard.picture("anticlockwise");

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
