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
  const fits = async (selector: string) => {
    const bar = await page.locator(".vjs-control-bar").boundingBox();
    const button = await page.locator(selector).boundingBox();
    if (!bar || !button) throw new Error("The control bar isn't showing");
    expect(button.width).toBeGreaterThan(20);
    expect(button.x + button.width).toBeLessThanOrEqual(bar.x + bar.width + 0.5);
  };
  await fits(".vjs-fullscreen-control");
  await page.screenshot({ path: test.info().outputPath("off.png") });
  // The narrowest iPhone with a current iOS
  await page.setViewportSize({ width: 375, height: 667 });
  await fits(".vjs-fullscreen-control");
  await page.setViewportSize({ width: 393, height: 852 });
  await page.locator(".vjs-vr-selector > button").evaluate(async (button) => {
    button.dispatchEvent(new Event("touchstart", { bubbles: true, cancelable: true }));
    await new Promise((resolve) => setTimeout(resolve, 700));
    const end = new Event("touchend", { bubbles: true, cancelable: true });
    button.dispatchEvent(end);
    // As a browser does
    if (!end.defaultPrevented) (button as HTMLElement).click();
  });
  await page.screenshot({ path: test.info().outputPath("menu.png") });
  await click(".vjs-vr-selector .vjs-menu-item:has-text('180 LR')");
  await expect.poll(() => cardboard.presenting()).toBe(true);
  await cardboard.pressBackArrow();
  await expect.poll(() => cardboard.presenting()).toBe(false);

  await page.evaluate(() => window.player.userActive(true));
  await page.screenshot({ path: test.info().outputPath("bar.png") });
  await expect(page.locator(".vjs-button-vr")).toBeHidden();
  await fits(".vjs-vr-selector");
  await click(".vjs-vr-selector > button");
  await expect.poll(() => cardboard.presenting()).toBe(true);
  expect(cardboard.errors).toEqual([]);
});

test("one tap works out the kind of VR and goes in, with or without sprites", async ({ page, stash }) => {
  test.slow();
  await poseAsIphone(page);
  let sprites = 0;
  page.on("response", (response) => {
    if (response.url().includes("_sprite") && response.ok()) sprites++;
  });
  const cardboard = new CardboardPage(page, stash.url, { videoJs: "", videoJsVr: "" });
  const tapDetect = async (id: string) => {
    await page.goto(`${stash.url}/scenes/${id}`);
    await page.locator(".cardboard-vr-one-button .vjs-vr-selector > button").waitFor({ state: "attached" });
    await page.evaluate(() => {
      const element = document.getElementById("VideoJsPlayer") as unknown as { player: Window["player"] };
      window.player = element.player;
      window.player.muted(true);
      window.player.loop(true);
      document.querySelector<HTMLElement>(".vjs-vr-selector > button")?.click();
    });
  };
  const projection = () => page.evaluate(() => window.player.vr().currentProjection_);

  await tapDetect(stash.stereoId);
  await expect.poll(() => cardboard.presenting(), { timeout: 10_000 }).toBe(true);
  expect(await projection()).toBe("180_LR");
  await expect(page.locator(".vjs-vr-selector .vjs-selected")).toContainText("180 LR");

  // Slow, so meanwhile check one that's too plain to tell
  const generated = stash.generateSprites();
  await tapDetect(stash.sceneId);
  await expect(page.getByText("Couldn't tell what kind of VR this is")).toBeVisible({ timeout: 10_000 });
  await expect(page.locator(".vjs-vr-selector .vjs-menu-content")).toBeVisible();
  // It'd be in the bar, faded out with it, once the video's been playing a while
  await expect(page.locator(".video-js")).toHaveClass(/vjs-user-inactive/);
  await expect(page.locator(".vjs-control-bar")).toHaveCSS("opacity", "1");
  await page.screenshot({ path: test.info().outputPath("unsure.png") });
  expect(await cardboard.presenting()).toBe(false);
  await generated;

  sprites = 0;
  await tapDetect(stash.stereoId);
  await expect.poll(() => cardboard.presenting(), { timeout: 10_000 }).toBe(true);
  expect(await projection()).toBe("180_LR");
  expect(sprites).toBeGreaterThan(0);
  expect(cardboard.errors).toEqual([]);
});
