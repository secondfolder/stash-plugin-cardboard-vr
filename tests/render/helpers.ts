import type { Page } from "@playwright/test";
import type { CardboardPage } from "./fixtures.ts";

export const lenses = (cardboard: CardboardPage) =>
  cardboard.page.evaluate(() => {
    const { viewer, device } = window.player.vr().vrDisplay.deviceInfo_;
    const { widthMeters, bevelMeters } = device;
    const { screenLensDistance: toScreen } = viewer;
    return { viewer: viewer.id, apart: viewer.interLensDistance, toScreen, width: widthMeters, bezel: bevelMeters };
  });

/** A video long enough to skip in, 10 minutes into its hour */
export async function inLongVideo(cardboard: CardboardPage): Promise<() => Promise<number>> {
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

/** How solid the menu or the timeline is, from 0 to 1 */
export const menuOpacity = (page: Page) =>
  page.evaluate(() => {
    type Hung = { renderOrder: number; visible: boolean; material: { opacity: number } };
    const { scene } = window.player.vr() as unknown as { scene: { children: Hung[] } };
    return scene.children.find(({ renderOrder, visible }) => renderOrder === 10 && visible)?.material.opacity;
  });

/** How far away the menu is, in metres */
export const menuDistance = (page: Page) =>
  page.evaluate(() => {
    type Hung = { renderOrder: number; position: { length(): number } };
    const { scene } = window.player.vr() as unknown as { scene: { children: Hung[] } };
    return scene.children.find(({ renderOrder }) => renderOrder === 10)?.position.length();
  });

export const UPRIGHT = { width: 393, height: 852 };
export const SIDEWAYS = { width: 852, height: 393 };
