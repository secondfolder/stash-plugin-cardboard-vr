import { expect, type Page } from "@playwright/test";
import { inFreshBrowsers } from "../render/fixtures.ts";
import { type Stash, withStash } from "./stash.ts";

export type StashOptions = {
  image: string;
  /** Different in each file of tests, which gets each its own Stash */
  file: string;
};

export const test = inFreshBrowsers.extend<object, StashOptions & { stash: Stash }>({
  image: ["", { option: true, scope: "worker" }],
  file: ["", { option: true, scope: "worker" }],
  stash: [async ({ image }, use) => withStash(image, use), { scope: "worker", timeout: 600_000 }],
});

/** Whether it's playing, or has got to its end, as the videos are only seconds long and a busy computer can be slower */
export const hasPlayed = (page: Page) => page.evaluate(() => !window.player.paused() || window.player.ended());

/** Has the page's time go by until it loads itself again */
export async function untilReloaded(page: Page): Promise<void> {
  let reloaded = false;
  page.once("load", () => {
    reloaded = true;
  });
  // It goes away in the middle of this
  const wait = () => page.evaluate(() => window.pageClock.passTime(1000)).catch(() => undefined);
  await expect
    .poll(
      async () => {
        if (!reloaded) await wait();
        return reloaded;
      },
      { intervals: [50] },
    )
    .toBe(true);
}

/** Finds the player, once there is one */
export async function findPlayer(page: Page): Promise<void> {
  await page.locator(".vjs-vr-selector").waitFor({ state: "attached" });
  await page.evaluate(() => {
    window.player = (document.getElementById("VideoJsPlayer") as unknown as { player: Window["player"] }).player;
  });
}
export const sceneIn = (page: Page) =>
  page.evaluate(() => /scene\/(\d+)/.exec(document.querySelector("video")?.currentSrc ?? "")?.[1]);
export const tapVrButton = (page: Page) =>
  page.evaluate(() => {
    window.player.muted(true);
    document.querySelector<HTMLElement>(".vjs-vr-selector > button")?.click();
  });

export { expect };
