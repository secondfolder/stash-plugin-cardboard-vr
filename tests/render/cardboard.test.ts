import { type CardboardPage, expect, test } from "./fixtures.ts";

test("draws the left and right halves of the video, one to each eye", async ({ cardboard }) => {
  await cardboard.open();
  await cardboard.chooseAndEnter("180_LR");
  await cardboard.expectBothEyes();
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
    expect(await cardboard.pageState()).toEqual({
      viewport: "width=device-width, initial-scale=1, viewport-fit=cover",
      overflow: "hidden",
      fullWindow: true,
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
  await expect.poll(() => cardboard.showingOwnCanvas()).toBe(true);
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
  await expect.poll(() => cardboard.showingOwnCanvas()).toBe(true);
  await cardboard.expectBothEyes();
  expect(cardboard.errors).toEqual([]);
});

test("leaves Cardboard mode when the projection is turned off", async ({ cardboard }) => {
  await cardboard.open();
  const page = await cardboard.pageState();
  await cardboard.chooseAndEnter("180_LR");
  await cardboard.choose("NONE");
  await expect.poll(() => cardboard.presenting()).toBe(false);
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
  await expect.poll(() => cardboard.presenting()).toBe(false);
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
  await cardboard.page.waitForTimeout(500);
  expect(await cardboard.presenting()).toBe(false);
  await cardboard.chooseAndEnter("360");
  expect(cardboard.errors).toEqual([]);
});

test("stays out of Cardboard mode when asked to", async ({ cardboard }) => {
  cardboard.settings = { stayOut: true };
  await cardboard.open();
  await cardboard.choose("180_LR");
  await cardboard.page.waitForTimeout(500);
  expect(await cardboard.presenting()).toBe(false);
  expect(cardboard.errors).toEqual([]);
});

test("follows the head, and starts with the video straight ahead", async ({ cardboard }) => {
  await cardboard.open();
  await cardboard.chooseAndEnter("180_LR");
  await cardboard.turnHead(120);
  expect(await cardboard.cameraFacing()).toEqual({ left: 0, up: 0 });
  // Once it's settled, and recentred for the last time
  await cardboard.page.waitForTimeout(1400);
  await cardboard.turnHead(150, 20);
  expect(await cardboard.cameraFacing()).toEqual({ left: 30, up: 20 });

  await cardboard.setSource();
  await expect.poll(() => cardboard.showingOwnCanvas()).toBe(true);
  await expect.poll(() => cardboard.cameraFacing()).toEqual({ left: 30, up: 20 });
  expect(cardboard.errors).toEqual([]);
});

test("drags a 180° video by its edge, and not a 360° one", async ({ cardboard }) => {
  await cardboard.open();
  await cardboard.chooseAndEnter("180_LR");
  await cardboard.turnHead(0);
  await cardboard.page.waitForTimeout(1400);
  for (let left = 0; left <= 120; left += 30) await cardboard.turnHead(left);
  expect((await cardboard.cameraFacing()).left).toBe(90);

  await cardboard.choose("360");
  await expect.poll(() => cardboard.showingOwnCanvas()).toBe(true);
  await expect.poll(async () => (await cardboard.cameraFacing()).left).toBe(90);
  await cardboard.turnHead(160);
  await expect.poll(async () => (await cardboard.cameraFacing()).left).toBe(130);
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
  await expect.poll(() => lenses(cardboard)).toMatchObject({ viewer: "CardboardVrCustom", apart: 0.06 });
  expect(cardboard.errors).toEqual([]);
});

test("uses a standard Cardboard's lenses unless told otherwise", async ({ cardboard }) => {
  await cardboard.open();
  await cardboard.chooseAndEnter("180_LR");
  expect(await lenses(cardboard)).toMatchObject({ viewer: "CardboardV2", apart: 0.064 });
});

test("says to turn the phone sideways while it's upright", async ({ cardboard }) => {
  await cardboard.open();
  const hint = cardboard.page.getByText("Turn your phone sideways");
  await cardboard.chooseAndEnter("180_LR");
  await expect(hint).toBeHidden();
  await cardboard.page.setViewportSize({ width: 393, height: 852 });
  await expect(hint).toBeVisible();
  await cardboard.pressBackArrow();
  await expect(hint).toHaveCount(0);
});

test.describe("on other devices", () => {
  test.use({ userAgent: undefined });

  test("does nothing", async ({ cardboard }) => {
    await cardboard.open({ platform: "MacIntel" });
    expect(await cardboard.page.evaluate(() => "__cardboardVr" in window)).toBe(false);
    expect(cardboard.errors).toEqual([]);
  });
});
