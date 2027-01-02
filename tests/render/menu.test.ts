import { PNG } from "pngjs";
import { expect, test } from "./fixtures.ts";
import { inLongVideo, menuDistance, SIDEWAYS, UPRIGHT } from "./helpers.ts";

test("pauses, and closes the menu with its button or by looking away", { tag: "@once" }, async ({ cardboard }) => {
  await cardboard.open();
  await cardboard.chooseAndEnter("180_LR");
  await cardboard.wearHeadset();
  await cardboard.flick(0, 20);
  expect(await cardboard.menuIsShowing()).toBe(true);
  await cardboard.stareAt("main", "Close menu", {}, 300);
  await cardboard.picture("closing");
  await cardboard.keepStill(900);
  expect(await cardboard.menuIsShowing()).toBe(false);
  await cardboard.stareAt("main", "Pause");
  expect(await cardboard.page.evaluate(() => window.player.paused())).toBe(false);
  await cardboard.moveHead({ to: [0, 0], ms: 500 }, { to: [0, 0], ms: 300 });

  await cardboard.flick(0, -20);
  await cardboard.stareAt("main", "Pause", {}, 400);
  await cardboard.picture("staring");
  await cardboard.keepStill(900);
  expect(await cardboard.page.evaluate(() => window.player.paused())).toBe(true);
  // Staring on doesn't press Play, which has taken its place
  const played = await cardboard.page.evaluateHandle(() => {
    const count = { times: 0 };
    window.player.on("play", () => count.times++);
    return count;
  });
  await cardboard.keepStill(1500);
  expect(await played.evaluate((count) => count.times)).toBe(0);
  expect(await cardboard.page.evaluate(() => window.player.paused())).toBe(true);
  await cardboard.moveHead({ to: [70, 0], ms: 500 }, { to: [70, 0], ms: 900 }, { to: [0, 0], ms: 500 });
  await cardboard.keepStill(800);
  // Were it still open, this would press Play
  await cardboard.stareAt("main", "Pause");
  expect(await cardboard.page.evaluate(() => window.player.paused())).toBe(true);
  // There are buttons for it in the video instead, now that there's no menu. This one's below where that opened
  await cardboard.moveHead({ to: [0, 0], ms: 300 }, { to: [0, -20], ms: 300 }, { to: [0, -20], ms: 400 });
  await cardboard.picture("paused");
  expect(await cardboard.page.evaluate(() => window.player.paused())).toBe(true);
  await cardboard.keepStill(1000);
  await cardboard.poll(() => cardboard.page.evaluate(() => window.player.paused())).toBe(false);
  expect(cardboard.errors).toEqual([]);
});

for (const [way, size] of [
  ["sideways", SIDEWAYS],
  ["upright", UPRIGHT],
] as const) {
  test(`opens the menu with a tap, and chooses what's tapped, with the page ${way}`, async ({ cardboard }) => {
    cardboard.source = "ordinary.webm";
    await cardboard.page.setViewportSize(size);
    await cardboard.open();
    await cardboard.chooseAndEnter("180_LR");
    await cardboard.holdPhone([-1, 0, 0], 1600);
    const paused = () => cardboard.page.evaluate(() => window.player.paused());
    await cardboard.tap(0.3, 0.3);
    expect(await paused()).toBe(false);
    await cardboard.picture("menu");
    await cardboard.tapTile("left", "main", "Pause");
    expect(await paused()).toBe(true);
    await cardboard.picture("paused-menu");
    await cardboard.tapTile("right", "main", "Play", { paused: true });
    expect(await paused()).toBe(false);
    // So that it can be seen to have worked
    await cardboard.poll(() => cardboard.menuIsShowing()).toBe(false);

    await cardboard.tap(0.3, 0.3);
    await cardboard.tapTile("right", "main", "More");
    await cardboard.picture("more");
    await cardboard.tapTile("left", "more", "Back");
    await cardboard.tapTile("left", "main", "Timeline");
    await cardboard.picture("timeline");
    // Away from the menu closes it, so the next one opens it again
    await cardboard.tap(0.02, 0.5);
    await cardboard.tap(0.3, 0.3);
    await cardboard.tapTile("right", "main", "Pause");
    expect(await paused()).toBe(true);
    await cardboard.tapTile("right", "main", "Exit VR", { paused: true });
    await cardboard.poll(() => cardboard.presenting()).toBe(false);
    expect(cardboard.errors).toEqual([]);
  });
}

test("turns the menu and the timeline as the phone's spun", { tag: "@once" }, async ({ cardboard }) => {
  const time = await inLongVideo(cardboard);
  const paused = () => cardboard.page.evaluate(() => window.player.paused());
  await cardboard.flick(0, 20);
  await cardboard.spinPhone(70);
  // At once, and not after catching up
  await cardboard.wait(0);
  await cardboard.picture("menu");
  // It's where it would be if the phone hadn't been spun
  await cardboard.tapTile("left", "main", "Unmute");
  expect(await cardboard.page.evaluate(() => window.player.muted())).toBe(false);
  await cardboard.spinPhone(-40);
  await cardboard.wait(0);
  await cardboard.tapTile("right", "main", "Pause");
  expect(await paused()).toBe(true);
  await cardboard.tapTile("right", "main", "Timeline");
  expect(Math.abs((await time()) - 1800)).toBeLessThan(40);
  await cardboard.wait(300);
  await cardboard.picture("timeline");
  expect(cardboard.errors).toEqual([]);
});

test("exits from the menu, and has no head controls when they're turned off", { tag: "@once" }, async ({
  cardboard,
}) => {
  await cardboard.open();
  await cardboard.chooseAndEnter("180_LR");
  await cardboard.wearHeadset();
  await cardboard.flick(0, 20);
  await cardboard.stareAt("main", "Exit VR", {}, 300);
  await cardboard.picture("exit");
  await cardboard.keepStill(1300);
  expect(await cardboard.presenting()).toBe(false);

  cardboard.settings = { noHeadControls: true };
  await cardboard.enter();
  await cardboard.wearHeadset();
  await cardboard.flick(0, 20);
  await cardboard.stareAt("main", "Pause");
  expect(await cardboard.page.evaluate(() => window.player.paused())).toBe(false);
  expect(cardboard.errors).toEqual([]);
});

test("has the menu in front of the viewer after the view's been moved in the page", async ({ cardboard }) => {
  const { page } = cardboard;
  const camera = () =>
    page.evaluate(() => {
      type Place = { x: number; y: number; z: number };
      const { position, quaternion } = window.player.vr().camera as unknown as Record<"position" | "quaternion", Place>;
      const rounded = ({ x, y, z }: Place) => [x, y, z].map((part) => Math.round(part * 100) / 100 + 0);
      return { at: rounded(position), facing: rounded(quaternion) };
    });
  await cardboard.open();
  await cardboard.chooseAndEnter("360");
  await cardboard.wearHeadset();
  await cardboard.pressCardboardButton();
  await cardboard.poll(() => cardboard.presenting()).toBe(false);
  await cardboard.wait(500);

  const box = await page.locator(".video-js canvas").first().boundingBox();
  if (!box) throw new Error("There's no picture to drag");
  // Not from the middle, where video.js's loading ring is if the computer's slow
  const [x, y] = [box.x + box.width / 4, box.y + box.height / 4];
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (const part of [0.1, 0.2, 0.3]) await page.mouse.move(x + box.width * part, y + box.height * part);
  await page.mouse.up();
  await cardboard.wait(300);
  const moved = await camera();
  expect(Math.hypot(...moved.at)).toBeGreaterThan(0.3);

  await cardboard.enter();
  await cardboard.wearHeadset();
  await cardboard.tap(0.3, 0.3);
  await cardboard.wait(300);
  expect((await camera()).at).toEqual([0, 0, 0]);
  await cardboard.picture("menu");
  // Not Pause, as a slow browser can have got to the end of the video and be paused already
  await cardboard.stareAt("main", "Unmute");
  expect(await page.evaluate(() => window.player.muted())).toBe(false);

  await cardboard.pressCardboardButton();
  await cardboard.poll(() => cardboard.presenting()).toBe(false);
  await cardboard.wait(300);
  // As it was left in the page
  expect((await camera()).at).toEqual(moved.at);
  expect(cardboard.errors).toEqual([]);
});

test("puts the menu just in front of what it's over in a 3D video", async ({ cardboard }) => {
  cardboard.source = "depth.webm";
  const { page } = cardboard;
  await cardboard.open();
  await cardboard.chooseAndEnter("180_LR");
  await cardboard.wearHeadset();
  // There has to be a frame to measure, which there isn't for a moment as it loads or starts again
  await page.evaluate(() => (window.player as unknown as { pause(): void }).pause());
  await page.waitForFunction(() => {
    const video = document.querySelector("video");
    return !!video && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && !video.seeking;
  });
  // What's ahead is a degree apart
  await cardboard.tap(0.3, 0.3);
  expect(await menuDistance(page)).toBeCloseTo(0.064 / (1.3 * (Math.PI / 180)), 0);
  await cardboard.picture("far");
  await cardboard.tapTile("left", "main", "Close menu");
  // And there's something on the left that's four
  await cardboard.moveHead({ to: [40, 0], ms: 1500 }, { to: [40, 0], ms: 300 });
  await cardboard.tap(0.3, 0.3);
  expect(await menuDistance(page)).toBeCloseTo(0.064 / (4.3 * (Math.PI / 180)), 1);
  await cardboard.wait(400);
  await cardboard.picture("near");
  expect(cardboard.errors).toEqual([]);
});

test("puts the menu in front of what it's over when that's been zoomed in on", { tag: "@once" }, async ({
  cardboard,
}) => {
  cardboard.source = "depth.webm";
  const { page } = cardboard;
  await page.addInitScript(() => localStorage.setItem("cardboard-vr-zoom", "1.5"));
  await cardboard.open();
  await cardboard.chooseAndEnter("180_LR");
  await cardboard.wearHeadset();
  await page.evaluate(() => (window.player as unknown as { pause(): void }).pause());
  await page.waitForFunction(() => {
    const video = document.querySelector("video");
    return !!video && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && !video.seeking;
  });
  // What was 40° to the left and four degrees apart is now further aside, and 1.3 times as big
  await cardboard.moveHead({ to: [57, 0], ms: 1500 }, { to: [57, 0], ms: 300 });
  await cardboard.tap(0.3, 0.3);
  expect(await menuDistance(page)).toBeCloseTo(0.064 / ((4 * 1.31 + 0.3) * (Math.PI / 180)), 1);
  await cardboard.wait(400);
  await cardboard.picture("zoomed");
  expect(cardboard.errors).toEqual([]);
});

test("draws the whole menu however close it is, and whichever way the head's turned", async ({ cardboard }) => {
  const { page } = cardboard;
  await cardboard.open();
  await cardboard.chooseAndEnter("360");
  await cardboard.wearHeadset();
  await cardboard.tap(0.3, 0.3);
  /** How much of it is the close button, which is the only thing that's white */
  const white = async () => {
    const { data } = PNG.sync.read(await page.screenshot({ scale: "css" }));
    let found = 0;
    for (let i = 0; i < data.length; i += 4) if (Math.min(...data.subarray(i, i + 3)) > 230) found++;
    return found;
  };
  await cardboard.wait(400);
  const before = await white();
  // As it would be for something in a video that's a quarter as far away
  await page.evaluate(() => {
    type Vector = { set(x: number, y: number, z: number): void };
    type Hung = { renderOrder: number; visible: boolean; position: Vector; scale: Vector };
    const { scene } = window.player.vr() as unknown as { scene: { children: Hung[] } };
    const menu = scene.children.find(({ renderOrder, visible }) => renderOrder === 10 && visible);
    for (const vector of [menu?.position, menu?.scale]) {
      if (!vector) throw new Error("There's no menu");
      const set = vector.set.bind(vector);
      vector.set = (x, y, z) => set(x / 4, y / 4, z / 4);
    }
  });
  await cardboard.wait(100);
  expect(await menuDistance(page)).toBeLessThan(0.45);
  await cardboard.moveHead({ to: [15, 0], ms: 400 });
  await cardboard.picture("close");
  expect(await white()).toBeGreaterThan(before * 0.9);
  expect(cardboard.errors).toEqual([]);
});
