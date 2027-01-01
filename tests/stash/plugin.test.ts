import { CardboardPage, poseAsIphone } from "../render/fixtures.ts";
import { expect, test } from "./fixtures.ts";

/** Without what Stash says when going to another page cuts off what it was asking for */
const pluginErrors = ({ errors }: CardboardPage) => errors.filter((error) => error !== "ApolloError: Load failed");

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
  // Stash's own pause button comes up when it's paused, which any button on a gamepad does
  await page.evaluate(() => document.querySelector(".video-js")?.classList.add("vjs-touch-enabled"));
  await page.evaluate(() => (window.player as unknown as { pause(): void }).pause());
  await expect(page.locator(".vjs-big-button-group")).toBeHidden();
  await page.evaluate(() => window.player.play());

  // Upright, the picture's turned, with nothing of Stash's over it
  await page.setViewportSize({ width: 393, height: 852 });
  await expect.poll(() => cardboard.coloursAt([0.5, 0.25], [0.5, 0.75])).toEqual(["red", "blue"]);
  const onTop = () => page.evaluate(() => document.elementFromPoint(innerWidth / 2, innerHeight - 10)?.closest("nav"));
  expect(await onTop()).toBeNull();
  await page.screenshot({ path: test.info().outputPath("upright.png") });
  await page.setViewportSize({ width: 852, height: 393 });

  await cardboard.pressBackArrow();
  expect(await cardboard.pageState()).toEqual(before);
  expect(pluginErrors(cardboard)).toEqual([]);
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
  expect(pluginErrors(cardboard)).toEqual([]);
});

test("one tap goes in, and asks for the kind of VR if there's no telling", async ({ page, stash }) => {
  test.slow();
  await poseAsIphone(page);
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

  const tap = () => page.evaluate(() => document.querySelector<HTMLElement>(".vjs-vr-selector > button")?.click());

  await tapDetect(stash.stereoId);
  await expect.poll(() => cardboard.presenting()).toBe(true);
  await expect.poll(projection).toBe("180_LR");
  await expect(page.locator(".vjs-vr-selector .vjs-selected")).toContainText("180 LR");

  // One that's too plain to tell. Without the phone's motion there's no menu to choose from
  await tapDetect(stash.sceneId);
  await expect.poll(() => cardboard.presenting()).toBe(true);
  await expect(page.getByText("Couldn't recognise the video type")).toBeVisible({ timeout: 12_000 });

  await tapDetect(stash.sceneId);
  await expect.poll(() => cardboard.presenting()).toBe(true);
  await cardboard.wearHeadset();
  await page.screenshot({ path: test.info().outputPath("identifying.png") });
  await page.waitForTimeout(6000);
  await page.screenshot({ path: test.info().outputPath("unsure.png") });
  await cardboard.stareAt("unsure", "360°");
  await expect.poll(projection).toBe("360");

  // It isn't asked again
  await cardboard.pressBackArrow();
  await tap();
  await expect.poll(() => cardboard.presenting()).toBe(true);
  expect(await projection()).toBe("360");
  expect(pluginErrors(cardboard)).toEqual([]);
});

test("starts with a guess while it's still loading, and changes it if it was wrong", async ({ page, stash }) => {
  test.slow();
  await stash.generateSprites();
  await poseAsIphone(page);
  // The name's wrong, the video's frames can't be read, and the sprites come late
  await page.addInitScript(() => {
    const { drawImage } = CanvasRenderingContext2D.prototype;
    CanvasRenderingContext2D.prototype.drawImage = function (...args: unknown[]) {
      if (!(args[0] instanceof HTMLVideoElement)) Reflect.apply(drawImage, this, args);
    };
  });
  await page.route("**/graphql", async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replaceAll("stereo.webm", "stereo_TB.webm");
    await route.fulfill({ response, body });
  });
  await page.route(/_sprite\.jpg/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 6000));
    await route.continue();
  });
  const cardboard = new CardboardPage(page, stash.url, { videoJs: "", videoJsVr: "" });
  await page.goto(`${stash.url}/scenes/${stash.stereoId}`);
  await page.locator(".cardboard-vr-one-button .vjs-vr-selector > button").waitFor({ state: "attached" });
  const took = await page.evaluate(async () => {
    const element = document.getElementById("VideoJsPlayer") as unknown as { player: Window["player"] };
    window.player = element.player;
    window.player.muted(true);
    window.player.loop(true);
    const tapped = performance.now();
    document.querySelector<HTMLElement>(".vjs-vr-selector > button")?.click();
    while (!["360_TB", "180_LR"].includes(window.player.vr().currentProjection_)) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    return performance.now() - tapped;
  });
  const projection = () => page.evaluate(() => window.player.vr().currentProjection_);
  expect(took).toBeLessThan(400);
  expect(await projection()).toBe("360_TB");
  await expect.poll(() => cardboard.presenting()).toBe(true);
  await page.waitForTimeout(300);
  await page.screenshot({ path: test.info().outputPath("identifying.png") });
  await expect.poll(projection, { timeout: 15_000 }).toBe("180_LR");
  await expect.poll(() => cardboard.showingOwnCanvas()).toBe(true);
  await page.waitForTimeout(300);
  await page.screenshot({ path: test.info().outputPath("changed.png") });
  expect(await cardboard.presenting()).toBe(true);
  expect(pluginErrors(cardboard)).toEqual([]);
});

test("shows ordinary videos on a big screen when asked to, and goes on to the next video", async ({ page, stash }) => {
  await poseAsIphone(page);
  const { ordinaryId, stereoId } = stash;
  const cardboard = new CardboardPage(page, stash.url, { videoJs: "", videoJsVr: "" });
  const open = async () => {
    await page.goto(`${stash.url}/scenes/${ordinaryId}?qs=${ordinaryId}&qs=${stereoId}`);
    await page.locator(".video-js .vjs-control-bar").waitFor({ state: "attached" });
  };
  await open();
  await page.waitForTimeout(1000);
  await expect(page.locator(".vjs-vr-selector")).toHaveCount(0);

  await stash.configure({ allVideos: true });
  await open();
  await page.locator(".cardboard-vr-one-button .vjs-vr-selector > button").waitFor({ state: "attached" });
  await page.evaluate(() => {
    const element = document.getElementById("VideoJsPlayer") as unknown as { player: Window["player"] };
    window.player = element.player;
    window.player.muted(true);
    document.querySelector<HTMLElement>(".vjs-vr-selector > button")?.click();
  });
  const projection = () => page.evaluate(() => window.player.vr().currentProjection_);
  await expect.poll(() => cardboard.presenting(), { timeout: 10_000 }).toBe(true);
  expect(await projection()).toBe("360");
  // The dark around the screen
  await expect.poll(() => cardboard.colours(0.07, 0.93)).toEqual(["black", "black"]);
  await page.screenshot({ path: test.info().outputPath("screen.png") });

  await cardboard.wearHeadset();
  await cardboard.flick(0, 20);
  await page.screenshot({ path: test.info().outputPath("menu.png") });
  await cardboard.stareAt("main", "Next", { hasNext: true, hasPrevious: true });
  await expect.poll(projection, { timeout: 15_000 }).toBe("180_LR");
  await expect.poll(() => cardboard.showingOwnCanvas()).toBe(true);
  expect(await cardboard.presenting()).toBe(true);
  await expect.poll(() => page.evaluate(() => window.player.paused())).toBe(false);
  await page.screenshot({ path: test.info().outputPath("next.png") });

  const scene = () => page.evaluate(() => /scene\/(\d+)/.exec(document.querySelector("video")?.currentSrc ?? "")?.[1]);
  await cardboard.pushStick(0, -1);
  await expect.poll(scene).toBe(ordinaryId);
  await page.waitForTimeout(500);
  await cardboard.pushStick(0, 0);
  await expect.poll(projection).toBe("360");
  await page.waitForTimeout(300);
  await cardboard.pushStick(0, 1);
  await expect.poll(scene).toBe(stereoId);
  await stash.configure({});
  expect(pluginErrors(cardboard)).toEqual([]);
});

test("adds to the O count, and takes it back", async ({ page, stash }) => {
  await poseAsIphone(page);
  await page.goto(`${stash.url}/scenes/${stash.sceneId}`);
  await page.locator(".vjs-vr-selector").waitFor({ state: "attached" });
  await page.evaluate(async () => {
    const element = document.getElementById("VideoJsPlayer") as unknown as { player: Window["player"] };
    window.player = element.player;
    window.player.muted(true);
    window.player.loop(true);
    await window.player.play();
  });
  const cardboard = new CardboardPage(page, stash.url, { videoJs: "", videoJsVr: "" });
  await page.evaluate(() => {
    const items = [...document.querySelectorAll<HTMLElement>(".vjs-vr-selector .vjs-menu-item")];
    items.find((item) => item.textContent?.includes("180 LR"))?.click();
  });
  await expect.poll(() => cardboard.presenting()).toBe(true);
  await cardboard.holdPhone([-1, 0, 0], 1600);
  const count = () =>
    page.evaluate(async (id) => {
      const response = await fetch("/graphql", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ query: `{ findScene(id: ${id}) { o_counter } }` }),
      });
      return (await response.json()).data.findScene.o_counter ?? 0;
    }, stash.sceneId);
  const before = await count();
  await cardboard.tap(0.3, 0.3);
  await cardboard.tapTile("left", "main", "More");
  await cardboard.tapTile("left", "more", "Add to O count");
  await expect.poll(count).toBe(before + 1);
  await page.waitForTimeout(300);
  await page.screenshot({ path: test.info().outputPath("added.png") });
  await cardboard.tapTile("left", "more", "Remove from O count", { addedO: true });
  await expect.poll(count).toBe(before);
  await page.waitForTimeout(300);
  await page.screenshot({ path: test.info().outputPath("removed.png") });
  expect(pluginErrors(cardboard)).toEqual([]);
});
