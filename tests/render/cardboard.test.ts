import { expect, test } from "./fixtures.ts";

test("draws the left and right halves of the video, one to each eye", async ({ cardboard }) => {
  await cardboard.open();
  await cardboard.choose("180_LR");
  await cardboard.enter();
  await cardboard.expectBothEyes();
  expect(cardboard.errors).toEqual([]);
});

test("goes back to how the page was, however Cardboard mode is left", async ({ cardboard }) => {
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
  await cardboard.choose("360");
  await cardboard.enter();
  await cardboard.choose("180_LR");
  await expect.poll(() => cardboard.showingOwnCanvas()).toBe(true);
  await cardboard.expectBothEyes();
  expect(cardboard.errors).toEqual([]);
});

test("leaves Cardboard mode when the projection is turned off", async ({ cardboard }) => {
  await cardboard.open();
  const page = await cardboard.pageState();
  await cardboard.choose("180_LR");
  await cardboard.enter();
  await cardboard.choose("NONE");
  await expect.poll(() => cardboard.presenting()).toBe(false);
  expect(await cardboard.pageState()).toEqual(page);

  await cardboard.choose("180_LR");
  await cardboard.enter();
  await cardboard.expectBothEyes();
  expect(cardboard.errors).toEqual([]);
});

test("leaves Cardboard mode when the player goes away, and works in the next one", async ({ cardboard }) => {
  await cardboard.open();
  const page = await cardboard.pageState();
  await cardboard.choose("180_LR");
  await cardboard.enter();
  await cardboard.page.evaluate(() => window.player.dispose());
  await expect.poll(() => cardboard.presenting()).toBe(false);
  expect(await cardboard.pageState()).toEqual(page);

  await cardboard.addPlayer();
  await cardboard.choose("180_LR");
  await cardboard.enter();
  await cardboard.expectBothEyes();
  await cardboard.pressBackArrow();
  expect(await cardboard.pageState()).toEqual(page);
  expect(cardboard.errors).toEqual([]);
});

test.describe("on other devices", () => {
  test.use({ userAgent: undefined });

  test("does nothing", async ({ cardboard }) => {
    await cardboard.open({ platform: "MacIntel" });
    expect(await cardboard.page.evaluate(() => "__cardboardVr" in window)).toBe(false);
    expect(cardboard.errors).toEqual([]);
  });
});
