import type { Page } from "@playwright/test";
import { isAndroid, picture } from "../render/fixtures.ts";
import { installPageClock } from "../render/page-clock.ts";
import { expect, findPlayer, test } from "./fixtures.ts";

test.use({ file: "on-computer" });

/** WebKit's user agent here is an iPhone's, which is enough for the libraries by itself */
async function beComputer(page: Page, version: () => string): Promise<void> {
  await page.addInitScript(() => {
    const userAgent =
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/27.2 Safari/605.1.15";
    Object.defineProperty(navigator, "userAgent", { get: () => userAgent, configurable: true });
  });
  await page.route("**/graphql", (route) => {
    if (route.request().postDataJSON()?.query !== "{ plugins { id version } }") return route.fallback();
    return route.fulfill({ json: { data: { plugins: [{ id: "cardboard-vr", version: version() }] } } });
  });
}

const presenting = (page: Page) =>
  page.evaluate(async () => {
    const { getVRDisplays } = navigator as unknown as { getVRDisplays(): Promise<{ isPresenting: boolean }[]> };
    return (await getVRDisplays.call(navigator))[0]?.isPresenting;
  });

async function startIt(page: Page): Promise<void> {
  const start = page.getByRole("button", { name: "Tap to start" });
  await expect(start).toBeEnabled();
  await findPlayer(page);
  await page.evaluate(() => window.player.muted(true));
  await start.click();
  await expect.poll(() => presenting(page)).toBe(true);
  await expect(page.locator(".cardboard-vr-start")).toBeHidden();
}

test("only test builds can be opened on a computer anyway", async ({ page, stash }) => {
  if (isAndroid(page)) return;
  let version = "1.1.0";
  await page.addInitScript(installPageClock);
  await beComputer(page, () => version);
  const open = page.getByRole("button", { name: "The phone's screen" });
  const answered = page.waitForResponse(
    (response) => !!response.request().postData()?.includes("{ plugins { id version } }"),
  );
  await page.goto(`${stash.url}/vr`);
  await answered;
  await expect(page.getByRole("heading", { name: "Open this on your phone" })).toBeVisible();
  await expect(open).toHaveCount(0);

  version = "1.1.0-dev.1";
  await page.reload();
  await expect(open).toBeVisible();
  await picture(page, "computer-dev");
  await open.click();
  await startIt(page);

  // The mouse stands in for the head
  const facing = () =>
    page.evaluate(
      () => (window.player as unknown as { vr(): { camera: { quaternion: { y: number } } } }).vr().camera.quaternion.y,
    );
  const before = await facing();
  await page.mouse.move(400, 200);
  await page.mouse.down();
  await page.mouse.move(200, 200, { steps: 5 });
  await page.mouse.up();
  const turned = async () => Math.abs((await facing()) - before);
  await expect.poll(turned).toBeGreaterThan(0.1);
  // A phone is recentred once it's settled in the headset, which would undo that
  await page.evaluate(() => window.pageClock.passTime(1500));
  expect(await turned()).toBeGreaterThan(0.1);

  // As the Escape key does. Left like that, the next test's page would be hidden behind it
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true);
  await page.evaluate(() => document.exitFullscreen());
  await expect.poll(() => presenting(page)).toBe(false);
});

test("shows what one eye sees on a computer, without filling the screen", async ({ page, stash }) => {
  if (isAndroid(page)) return;
  await beComputer(page, () => "1.1.0-dev.1");
  // Any shape of window will do, where an upright phone would have the picture turned
  await page.setViewportSize({ width: 600, height: 700 });
  await page.goto(`${stash.url}/vr`);
  await page.getByRole("button", { name: "What one eye sees" }).click();
  await startIt(page);
  expect(await page.evaluate(() => !!document.fullscreenElement)).toBe(false);
  await expect(page.locator("html")).not.toHaveClass(/cardboard-vr-upright/);
  await picture(page, "one-eye");
  await page.mouse.click(300, 350);
  await picture(page, "one-eye-menu");
  await page.setViewportSize({ width: 1100, height: 500 });
  await picture(page, "one-eye-wide");
  // Pause is just above the middle of the menu. That's to the right, as the left eye sees further to its left
  await page.mouse.click(600, 226);
  await expect.poll(() => page.evaluate(() => window.player.paused())).toBe(true);

  await page.keyboard.press("Escape");
  await expect.poll(() => presenting(page)).toBe(false);
});
