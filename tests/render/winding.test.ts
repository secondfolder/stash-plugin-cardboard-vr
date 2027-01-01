import { type CardboardPage, expect, test } from "./fixtures.ts";

/** Whether it's going faster than it plays, by playing fast or by jumping along */
const winding = (cardboard: CardboardPage) =>
  cardboard.page.evaluate(() => window.player.playbackRate() > 1 || window.player.paused());

test("rewinds and goes forward by looking to the side", { tag: "@once" }, async ({ cardboard }) => {
  cardboard.source = "ordinary.webm";
  await cardboard.open();
  await cardboard.chooseAndEnter("180_LR");
  await cardboard.wearHeadset();
  const time = () => cardboard.page.evaluate(() => window.player.currentTime());
  await cardboard.flick(0, 20);
  await cardboard.stareAt("main", "Fast / rewind");
  // Looking on at the button for it, off to the left, doesn't start it rewinding
  await cardboard.keepStill(600);
  expect(await cardboard.page.evaluate(() => window.player.paused())).toBe(false);
  const started = await time();
  await cardboard.moveHead({ to: [0, 0], ms: 400 }, { to: [-22, 0], ms: 300 }, { to: [-22, 0], ms: 500 });
  await cardboard.poll(() => winding(cardboard)).toBe(true);
  await cardboard.poll(time).toBeGreaterThan(started + 4);
  // The view stays where it was
  expect((await cardboard.cameraFacing()).left).toBe(0);
  await cardboard.picture("wind");
  // It goes on winding until the head's back in the middle
  await cardboard.moveHead({ to: [0, 0], ms: 300 });
  const furthest = await time();
  await cardboard.moveHead({ to: [22, 0], ms: 300 });
  await cardboard.poll(time).toBeLessThan(furthest - 2);
  await cardboard.moveHead({ to: [0, 0], ms: 300 }, { to: [0, 0], ms: 500 });
  await cardboard.flick(0, 20);
  expect(await cardboard.page.evaluate(() => window.player.paused())).toBe(false);
  await cardboard.moveHead({ to: [20, 0], ms: 900 });
  expect((await cardboard.cameraFacing()).left).toBe(20);
  expect(cardboard.errors).toEqual([]);
});

test("keeps the view still while winding with the head tilted down", { tag: "@once" }, async ({ cardboard }) => {
  cardboard.source = "ordinary.webm";
  await cardboard.open();
  await cardboard.chooseAndEnter("360");
  await cardboard.wearHeadset();
  await cardboard.moveHead({ to: [0, -25], ms: 800 }, { to: [0, -25], ms: 500 });
  await cardboard.moveHead({ to: [0, -5], ms: 180 }, { to: [0, -25], ms: 180 }, { to: [0, -25], ms: 400 });
  await cardboard.stareAt("main", "Fast / rewind", {}, 1300, -25);
  await cardboard.moveHead({ to: [0, -25], ms: 400 }, { to: [0, -25], ms: 500 });
  const before = await cardboard.cameraFacing();
  const time = () => cardboard.page.evaluate(() => window.player.currentTime());
  const started = await time();
  await cardboard.moveHead({ to: [-35, -25], ms: 500 }, { to: [-35, -25], ms: 1000 });
  await cardboard.poll(() => winding(cardboard)).toBe(true);
  await cardboard.poll(time).toBeGreaterThan(started + 2.5);
  const after = await cardboard.cameraFacing();
  expect(Math.abs(after.left - before.left)).toBeLessThanOrEqual(1);
  expect(Math.abs(after.up - before.up)).toBeLessThanOrEqual(1);
  expect(cardboard.errors).toEqual([]);
});

test("rewinds and goes forward with a gamepad", { tag: "@once" }, async ({ cardboard }) => {
  cardboard.source = "ordinary.webm";
  await cardboard.open();
  await cardboard.chooseAndEnter("180_LR");
  const time = () => cardboard.page.evaluate(() => window.player.currentTime());
  await cardboard.pushStick(0.8, 0);
  await cardboard.poll(time).toBeGreaterThan(6);
  await cardboard.picture("gamepad");
  await cardboard.pushStick(-1, 0);
  await cardboard.poll(time).toBeLessThan(2);
  await cardboard.pushStick(0.05, 0);
  await cardboard.poll(() => cardboard.page.evaluate(() => window.player.paused())).toBe(false);
  expect(cardboard.errors).toEqual([]);
});
