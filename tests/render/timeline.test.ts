import { PNG } from "pngjs";
import { expect, test } from "./fixtures.ts";
import { inLongVideo, menuOpacity } from "./helpers.ts";

/** The timeline's this much higher than in the menu after skipping */
const HIGHER = 8;

test("skips a minute with a flick, and shows the timeline for a while", { tag: "@once" }, async ({ cardboard }) => {
  const time = await inLongVideo(cardboard);
  /** Whether it's shown where the viewer's looking */
  const pointing = () =>
    cardboard.page.evaluate(() => {
      type Hung = { renderOrder: number; visible: boolean };
      const { scene } = window.player.vr() as unknown as { scene: { children: Hung[] } };
      return scene.children.find(({ renderOrder }) => renderOrder === 12)?.visible;
    });
  // Looking around isn't a flick
  await cardboard.moveHead({ to: [40, 0], ms: 700 }, { to: [0, 0], ms: 900 });
  expect(await time()).toBe(600);
  await cardboard.flick(-25);
  expect(await time()).toBe(660);
  expect(await cardboard.menuIsShowing()).toBe(true);
  expect(await pointing()).toBe(false);
  await cardboard.picture("skipped");

  await cardboard.moveHead({ to: [6, 0], ms: 400 });
  expect(await pointing()).toBe(true);
  await cardboard.picture("pointing");
  await cardboard.moveHead({ to: [0, 0], ms: 400 });
  expect(await pointing()).toBe(true);
  await cardboard.keepStill(3200);
  expect(await pointing()).toBe(false);
  expect(await cardboard.menuIsShowing()).toBe(false);
  await cardboard.stareAt("kept", "Timeline", {}, 1800, HIGHER);
  expect(await time()).toBe(660);
  await cardboard.moveHead({ to: [0, 0], ms: 500 }, { to: [0, 0], ms: 500 });

  await cardboard.flick(-25);
  expect(await time()).toBe(720);
  await cardboard.flick(25);
  expect(await time()).toBe(660);
  expect(cardboard.errors).toEqual([]);
});

test("keeps the timeline once it's been looked at, until it's hidden", { tag: "@once" }, async ({ cardboard }) => {
  const time = await inLongVideo(cardboard);
  await cardboard.flick(-25);
  expect(await menuOpacity(cardboard.page)).toBe(0.5);
  await cardboard.picture("see-through");
  // It's solid while it's looked at
  await cardboard.stareAt("kept", "Timeline", {}, 300, HIGHER);
  expect(await menuOpacity(cardboard.page)).toBe(1);
  await cardboard.moveHead({ to: [0, 0], ms: 250 }, { to: [0, 0], ms: 1000 });
  expect(await menuOpacity(cardboard.page)).toBe(0.5);
  // And for good once it's been used
  await cardboard.stareAt("kept", "Timeline", {}, 1500, HIGHER);
  expect(Math.abs((await time()) - 1800)).toBeLessThan(40);
  await cardboard.picture("kept");
  // Looking back up isn't a nod, and it stays however long that is
  await cardboard.moveHead({ to: [0, 0], ms: 250 }, { to: [0, 0], ms: 3200 });
  expect(await menuOpacity(cardboard.page)).toBe(1);
  await cardboard.picture("still-there");
  const before = await time();
  await cardboard.flick(-25);
  expect(await time()).toBe(before + 60);

  await cardboard.stareAt("kept", "Hide timeline", {}, 1200, HIGHER);
  await cardboard.picture("hidden");
  await cardboard.stareAt("kept", "Timeline", {}, 1500, HIGHER);
  expect(await time()).toBe(before + 60);
  expect(cardboard.errors).toEqual([]);
});

test("jumps to a place on the timeline", { tag: "@once" }, async ({ cardboard }) => {
  cardboard.source = "ordinary.webm";
  await cardboard.open();
  await cardboard.chooseAndEnter("180_LR");
  await cardboard.wearHeadset();
  await cardboard.flick(0, 20);
  await cardboard.stareAt("main", "Timeline", {}, 800);
  await cardboard.picture("aiming");
  // It plays on from there, for who knows how long before it's asked
  const jumped = await cardboard.page.evaluateHandle(() => {
    const to: number[] = [];
    window.player.on("seeking", () => to.push(window.player.currentTime()));
    return to;
  });
  await cardboard.keepStill(900);
  await cardboard.poll(() => jumped.evaluate((to) => to.length)).toBeGreaterThan(0);
  const time = await jumped.evaluate((to) => to[0]);
  expect(time).toBeGreaterThan(19);
  expect(time).toBeLessThan(22);
  // Only the timeline's left, and the ways out of it
  await cardboard.picture("timeline");
  await cardboard.stareAt("timeline", "Back");
  await cardboard.stareAt("main", "Pause");
  expect(await cardboard.page.evaluate(() => window.player.paused())).toBe(true);
  expect(cardboard.errors).toEqual([]);
});

test("goes to the next and previous markers, and says what they are", { tag: "@once" }, async ({ cardboard }) => {
  await cardboard.open();
  await cardboard.chooseAndEnter("180_LR");
  const marker = (seconds: number, title: string, name = "Place") => ({ seconds, title, primary_tag: { name } });
  await cardboard.page.route("**/graphql", (route) =>
    route.fulfill({
      json: {
        data: {
          findScene: {
            id: "1",
            files: [],
            paths: { sprite: null, vtt: null },
            scene_markers: [
              marker(1810, "Stars"),
              marker(900, "", "Sunset"),
              marker(700, "Lake"),
              marker(701, "Boat"),
              marker(701, "Lake"),
            ],
          },
        },
      },
    }),
  );
  await cardboard.untilAnswered("scene_markers", () =>
    cardboard.page.evaluate(() => {
      const video = document.querySelector("video") as HTMLVideoElement;
      Object.defineProperty(video, "currentSrc", { value: `${location.origin}/scene/1/stream` });
      let time = 600;
      Object.assign(window.player, {
        duration: () => 3600,
        currentTime: (to?: number) => {
          time = to ?? time;
          return time;
        },
      });
    }),
  );
  const time = () => cardboard.page.evaluate(() => window.player.currentTime());
  await cardboard.wearHeadset();
  const has = { hasMarkers: true, nextMarker: true, previousMarker: true };
  await cardboard.tap(0.3, 0.3);
  await cardboard.picture("first");
  // There isn't one yet, so it's greyed out
  await cardboard.tapTile("left", "main", "Previous marker", has);
  expect(await time()).toBe(600);
  await cardboard.tapTile("left", "main", "Next marker", has);
  expect(await time()).toBe(700);
  await cardboard.wait(200);
  await cardboard.picture("names");
  await cardboard.tapTile("right", "main", "Next marker", has);
  expect(await time()).toBe(900);
  await cardboard.tapTile("right", "main", "Next marker", has);
  expect(await time()).toBe(1810);
  await cardboard.tapTile("right", "main", "Next marker", has);
  expect(await time()).toBe(1810);
  await cardboard.tapTile("left", "main", "Previous marker", has);
  expect(await time()).toBe(900);

  // They're on the timeline too. The one at 1810 s is as good as in its middle
  await cardboard.stareAt("main", "Timeline", has, 300);
  await cardboard.picture("on-timeline");
  await cardboard.keepStill(1300);
  expect(await time()).toBe(1810);
  expect(cardboard.errors).toEqual([]);
});

test("shows what's at each place on the timeline, and a marker's own picture if there is one", async ({
  cardboard,
}) => {
  const { page } = cardboard;
  await cardboard.open();
  await cardboard.chooseAndEnter("360");
  const plain = (width: number, height: number, colour: [number, number, number]) => {
    const image = new PNG({ width, height });
    for (let i = 0; i < width * height; i++) image.data.set([...colour, 255], i * 4);
    return PNG.sync.write(image);
  };
  await page.route("**/sprite.jpg", (route) =>
    route.fulfill({ contentType: "image/png", body: plain(160, 90, [0, 200, 0]) }),
  );
  await page.route("**/sprite.vtt", (route) =>
    route.fulfill({ body: "WEBVTT\n\n00:00:00.000 --> 01:00:00.000\nsprite.jpg#xywh=0,0,160,90\n" }),
  );
  // What it is doesn't matter to the browser. Stash's stand-in for one it hasn't made is the only PNG
  await page.route("**/marker/*", (route) => {
    const made = route.request().url().endsWith("/1");
    const colour: [number, number, number] = made ? [200, 200, 0] : [200, 0, 200];
    return route.fulfill({ contentType: made ? "image/jpeg" : "image/png", body: plain(320, 180, colour) });
  });
  await page.route("**/graphql", (route) =>
    route.fulfill({
      json: {
        data: {
          findScene: {
            id: "1",
            files: [],
            paths: { sprite: "/sprite.jpg", vtt: "/sprite.vtt" },
            scene_markers: [
              { seconds: 1800, title: "Stars", screenshot: "/marker/1" },
              { seconds: 2700, title: "Sunset", screenshot: "/marker/2" },
            ],
          },
        },
      },
    }),
  );
  await cardboard.untilAnswered("scene_markers", () =>
    page.evaluate(() => {
      const video = document.querySelector("video") as HTMLVideoElement;
      Object.defineProperty(video, "currentSrc", { value: `${location.origin}/scene/1/stream` });
      Object.assign(window.player, { duration: () => 3600, currentTime: () => 600 });
    }),
  );
  await cardboard.wearHeadset();
  await cardboard.tap(0.3, 0.3);
  /** How many of the left eye's pixels are this colour, out of a thousand */
  const shown = async (red: number, green: number, blue: number) => {
    const { data, width, height } = PNG.sync.read(await page.screenshot({ scale: "css" }));
    let found = 0;
    for (let i = 0; i < width * height; i++) {
      if (i % width > width / 2) continue;
      const near = (at: number, wanted: number) => Math.abs((data[i * 4 + at] ?? 0) - wanted) < 12;
      if (near(0, red) && near(1, green) && near(2, blue)) found++;
    }
    return (found / (width * height)) * 2000;
  };
  const has = { hasMarkers: true, nextMarker: true };
  // The one in the middle has its own, and the next only has Stash's stand-in, so it's the closest small frame
  await cardboard.stareAt("main", "Timeline", has, 600);
  await cardboard.picture("own");
  expect(await shown(200, 200, 0)).toBeGreaterThan(5);
  expect(await shown(0, 200, 0)).toBe(0);
  const { left, up } = await cardboard.cameraFacing();
  const quarter = (Math.atan((860 / 4 / 640) * Math.tan(Math.PI / 6)) * 180) / Math.PI;
  await cardboard.moveHead({ to: [left - quarter, up], ms: 400 }, { to: [left - quarter, up], ms: 600 });
  await cardboard.picture("sprite");
  expect(await shown(0, 200, 0)).toBeGreaterThan(5);
  expect(await shown(200, 0, 200)).toBe(0);
  expect(cardboard.errors).toEqual([]);
});
