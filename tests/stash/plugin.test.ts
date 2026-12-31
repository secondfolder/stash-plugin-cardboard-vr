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
  await page.waitForFunction(() => window.player.vr().vrDisplay && window.player.vr().controls3d);
  await cardboard.enter();
  await cardboard.expectBothEyes();

  await cardboard.pressBackArrow();
  expect(await cardboard.pageState()).toEqual(before);
  expect(cardboard.errors).toEqual([]);
});
