import { CardboardPage, poseAsIphone } from "../render/fixtures.ts";
import { expect, test } from "./fixtures.ts";

test("Stash loads the plugin, and Cardboard mode draws and leaves cleanly", async ({ page, stash }) => {
  await poseAsIphone(page);
  await page.goto(`${stash.url}/scenes/${stash.sceneId}`);
  await page.locator(".vjs-vr-selector").waitFor({ state: "attached" });
  expect(await page.evaluate(() => "__cardboardVr" in window)).toBe(true);

  await page.evaluate(async () => {
    const element = document.getElementById("VideoJsPlayer") as unknown as { player: Window["player"] };
    window.player = element.player;
    window.player.muted(true);
    window.player.loop(true);
    await window.player.play();
  });
  const cardboard = new CardboardPage(page, stash.url, { videoJs: "", videoJsVr: "" });
  const before = await cardboard.pageState();
  await page.evaluate(() => {
    const items = [...document.querySelectorAll<HTMLElement>(".vjs-vr-selector .vjs-menu-item")];
    items.find((item) => item.textContent?.includes("180 LR"))?.click();
  });
  await expect.poll(() => cardboard.presenting()).toBe(true);
  await cardboard.expectBothEyes();
  await expect(page.locator(".vjs-control-bar")).toBeHidden();

  // Upright, there's the hint, with nothing of Stash's over it
  await page.setViewportSize({ width: 393, height: 852 });
  await expect(page.getByText("Turn your phone sideways")).toBeVisible();
  const onTop = () => page.evaluate(() => document.elementFromPoint(innerWidth / 2, innerHeight - 10)?.closest("nav"));
  expect(await onTop()).toBeNull();
  await page.screenshot({ path: test.info().outputPath("upright.png") });
  await page.setViewportSize({ width: 852, height: 393 });

  await cardboard.pressBackArrow();
  expect(await cardboard.pageState()).toEqual(before);
  expect(cardboard.errors).toEqual([]);
});

test("everything can be tapped with the phone upright, even for a long video", async ({ page, stash }) => {
  await poseAsIphone(page);
  await page.setViewportSize({ width: 393, height: 852 });
  await page.goto(`${stash.url}/scenes/${stash.sceneId}`);
  await page.locator(".vjs-vr-selector").waitFor({ state: "attached" });
  await page.evaluate(async () => {
    const element = document.getElementById("VideoJsPlayer") as unknown as { player: Window["player"] };
    window.player = element.player;
    window.player.muted(true);
    window.player.loop(true);
    await window.player.play();
  });
  await page.addStyleTag({
    content: `.vjs-current-time-display { font-size: 0 }
      .vjs-current-time-display::after { font-size: 1rem; content: "1:02:03" }`,
  });
  const cardboard = new CardboardPage(page, stash.url, { videoJs: "", videoJsVr: "" });

  // Real clicks, which fail if something's over the button. The bar would otherwise fade out while they wait
  await page.evaluate(() => {
    window.player.options({ inactivityTimeout: 0 });
    window.player.userActive(true);
  });
  const click = (selector: string) => page.locator(selector).click({ timeout: 5000 });
  await click(".vjs-vr-selector > button");
  await page.screenshot({ path: test.info().outputPath("menu.png") });
  await click(".vjs-vr-selector .vjs-menu-item:has-text('180 LR')");
  await expect.poll(() => cardboard.presenting()).toBe(true);
  await cardboard.pressBackArrow();
  await expect.poll(() => cardboard.presenting()).toBe(false);

  await page.evaluate(() => window.player.userActive(true));
  await page.screenshot({ path: test.info().outputPath("bar.png") });
  const bar = await page.locator(".vjs-control-bar").boundingBox();
  const button = await page.locator(".vjs-button-vr").boundingBox();
  if (!bar || !button) throw new Error("The control bar isn't showing");
  expect(button.width).toBeGreaterThan(20);
  expect(button.x + button.width).toBeLessThanOrEqual(bar.x + bar.width + 0.5);
  await click(".vjs-button-vr");
  await expect.poll(() => cardboard.presenting()).toBe(true);
  expect(cardboard.errors).toEqual([]);
});
