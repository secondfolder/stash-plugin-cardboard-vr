import type { Page } from "@playwright/test";
import jsQR from "jsqr";
import { PNG } from "pngjs";
import { CardboardPage, isAndroid, picture, poseAsPhone } from "../render/fixtures.ts";
import { expect, findPlayer, hasPlayed, sceneIn, test, untilReloaded } from "./fixtures.ts";

test.use({ file: "vr-page" });

const pathOf = (page: Page) => new URL(page.url()).pathname;
const start = (page: Page) => page.getByRole("button", { name: "Tap to start" });
/** For as long as a finger would be on it, and on its words, which is where it could be lost */
const tapStart = (page: Page) => page.getByText("Tap to start").click({ delay: 200 });
const cover = (page: Page) => page.locator(".cardboard-vr-start");
const queue = (page: Page) => page.locator("#queue-content li");
const mute = (page: Page) => page.evaluate(() => window.player.muted(true));

test("plays the VR videos in a random order, all at its own address", async ({ page, stash }) => {
  // There's nothing of this one to play
  type Made = { sceneCreate: { id: string } };
  const { findTags } = await stash.gql<{ findTags: { tags: { id: string }[] } }>("{ findTags { tags { id } } }");
  const input = { title: "No video", tag_ids: findTags.tags.map(({ id }) => id) };
  const create = "mutation ($input: SceneCreateInput!) { sceneCreate(input: $input) { id } }";
  const { sceneCreate } = await stash.gql<Made>(create, { input });

  await poseAsPhone(page);
  const cardboard = new CardboardPage(page, stash.url, { videoJs: "", videoJsVr: "" });
  await page.goto(`${stash.url}/vr`);
  await expect(start(page)).toBeEnabled();
  await picture(page, "cover");
  await findPlayer(page);
  await mute(page);
  await expect(queue(page)).toHaveCount(2);
  await expect(queue(page).first()).toHaveClass(/current/);
  const first = await sceneIn(page);
  expect([stash.sceneId, stash.stereoId]).toContain(first);

  await tapStart(page);
  await cardboard.poll(() => cardboard.presenting()).toBe(true);
  await expect(cover(page)).toBeHidden();
  // It goes on to the next when it ends, which is soon enough from here
  await page.evaluate(() => {
    const { player } = window as unknown as { player: { currentTime(to: number): void; duration(): number } };
    player.currentTime(player.duration() - 0.5);
  });
  await cardboard.poll(() => sceneIn(page)).not.toBe(first);
  await cardboard.poll(() => cardboard.showingOwnCanvas()).toBe(true);
  await cardboard.poll(() => hasPlayed(page)).toBe(true);
  expect(await cardboard.presenting()).toBe(true);
  await expect(queue(page).last()).toHaveClass(/current/);
  expect(pathOf(page)).toBe("/vr");
  await stash.gql("mutation ($id: ID!) { sceneDestroy(input: { id: $id }) }", { id: sceneCreate.id });
  expect(cardboard.errors).toEqual([]);
});

test("tries again if Stash's scene page doesn't load", async ({ page, stash }) => {
  await poseAsPhone(page);
  let failed = 0;
  // The browser asks for it ahead of time, and again when that fails
  await page.route(/\/assets\/Scene-[^/]*\.js$/, (route) => (failed++ < 2 ? route.abort() : route.continue()));
  await page.goto(`${stash.url}/vr`);
  await expect(start(page)).toBeEnabled();
  expect(failed).toBeGreaterThan(2);
  expect(pathOf(page)).toBe("/vr");
});

test("browsing from there stays there, in Cardboard mode", async ({ page, stash }) => {
  await poseAsPhone(page);
  const cardboard = new CardboardPage(page, stash.url, { videoJs: "", videoJsVr: "" });
  await page.goto(`${stash.url}/vr`);
  await expect(start(page)).toBeEnabled();
  await findPlayer(page);
  await page.evaluate(() => {
    window.player.muted(true);
    // Or the next one would start, and the menu would be another
    window.player.loop(true);
  });
  await tapStart(page);
  await cardboard.poll(() => cardboard.presenting()).toBe(true);
  const other = (await sceneIn(page)) === stash.stereoId ? "pattern.webm" : "stereo.webm";
  await cardboard.wearHeadset();
  await cardboard.tap(0.3, 0.3);
  await cardboard.tapTile("left", "main", "More", { cantExit: true, hasQueue: true, hasNext: true });
  await cardboard.untilAnswered("findScenes(", () => cardboard.tapTile("left", "more", "Browse", { hasQueue: true }));
  await cardboard.tapTile("left", "browse", "Filter & sort");
  await cardboard.wait(300);
  await cardboard.untilAnswered("findScenes(", () => cardboard.tapTile("left", "filter", "A to Z"));
  await cardboard.tapTile("left", "filter", "Back");
  await cardboard.wait(1000);
  const items = ["pattern.webm", "stereo.webm"].map((title) => ({ id: "", title, vr: true }));
  await cardboard.tapTile("right", "browse", other, { browse: { items, from: 0, offset: 0 } });
  await cardboard.poll(() => sceneIn(page)).toBe(other === "stereo.webm" ? stash.stereoId : stash.sceneId);
  await cardboard.poll(() => cardboard.showingOwnCanvas()).toBe(true);
  expect(await cardboard.presenting()).toBe(true);
  await expect(page.locator(".queue-scene-title")).toHaveText(["pattern.webm", "stereo.webm"]);
  expect(pathOf(page)).toBe("/vr");

  await cardboard.pressBackArrow();
  await cardboard.poll(() => cardboard.presenting()).toBe(false);
  // The cover's there again, rather than the page
  await expect(page.getByRole("button", { name: "Tap to continue" })).toBeEnabled();
  await picture(page, "continue");
  const paused = () => page.evaluate(() => window.player.paused());
  await cardboard.poll(paused).toBe(true);
  await page.getByText("Tap to continue").click({ delay: 200 });
  await cardboard.poll(() => cardboard.presenting()).toBe(true);
  await cardboard.poll(paused).toBe(false);
  await expect(cover(page)).toBeHidden();
  // Nor is there any of the page behind the picture
  await expect(page.locator(".scene-header")).toBeHidden();
  await expect(page.locator(".video-js > video")).toBeVisible();

  await cardboard.pressBackArrow();
  await expect(page.getByRole("button", { name: "Tap to continue" })).toBeEnabled();
  await expect(page.locator(".scene-header")).toBeVisible();
  expect(cardboard.errors).toEqual([]);
});

test("it's in the menu, which shuffles again", async ({ page, stash }) => {
  await poseAsPhone(page);
  await page.setViewportSize({ width: 393, height: 852 });
  await page.goto(`${stash.url}/stats`);
  const item = page.locator(".cardboard-vr-link");
  const choose = async () => {
    await page.locator(".nav-menu-toggle").click();
    await item.click();
    await expect(item).toBeHidden();
  };
  await page.locator(".nav-menu-toggle").click();
  await expect(item).toBeInViewport({ ratio: 1 });
  await picture(page, "menu");
  await page.locator(".nav-menu-toggle").click();
  await expect(item).toBeHidden();
  await choose();
  await expect(start(page)).toBeEnabled();
  expect(pathOf(page)).toBe("/vr");
  await picture(page, "cover-upright");
  await expect(queue(page)).toHaveCount(2);

  // Going elsewhere takes the cover along with the page
  await page.goBack();
  await expect(cover(page)).toHaveCount(0);
  expect(pathOf(page)).toBe("/stats");
  await choose();
  await expect(start(page)).toBeEnabled();
});

test("is switched on in Stash's setting for the menu the first time, and can be switched off", async ({
  page,
  stash,
}) => {
  type Found = { configuration: { interface: { menuItems: string[]; language: string; soundOnPreview: boolean } } };
  const inStash = async () =>
    (await stash.gql<Found>("{ configuration { interface { menuItems language soundOnPreview } } }")).configuration
      .interface;
  const others = ["scenes", "tags"];
  await stash.configure({ lensDistance: 60 });
  await stash.gql("mutation ($input: ConfigInterfaceInput!) { configureInterface(input: $input) { menuItems } }", {
    input: { menuItems: others, language: "en-GB", soundOnPreview: true },
  });
  await page.setViewportSize({ width: 1400, height: 800 });
  await page.goto(`${stash.url}/settings?tab=interface`);
  const item = page.locator(".cardboard-vr-link");
  await expect(item).toBeVisible();
  await expect(item).toHaveText("VR");
  expect(await inStash()).toEqual({ menuItems: [...others, "vr"], language: "en-GB", soundOnPreview: true });
  const saved = async () =>
    (await stash.gql<{ configuration: { plugins: object } }>("{ configuration { plugins } }")).configuration.plugins;
  await expect.poll(saved).toMatchObject({ "cardboard-vr": { lensDistance: 60, addedToMenu: true } });

  const choice = page.locator("#menu-items-vr");
  await expect(page.locator(".setting", { has: choice })).toContainText("VR");
  await expect(choice).toBeChecked();
  await choice.scrollIntoViewIfNeeded();
  await picture(page, "setting");
  // Changing another leaves it on
  await page.locator("#menu-items-images").press("Space");
  await expect.poll(async () => (await inStash()).menuItems.toSorted()).toEqual(["images", "scenes", "tags", "vr"]);
  await expect(choice).toBeChecked();
  await page.locator("#menu-items-images").press("Space");
  await expect.poll(async () => (await inStash()).menuItems.toSorted()).toEqual(["scenes", "tags", "vr"]);
  await choice.press("Space");
  await expect(choice).not.toBeChecked();
  await expect(item).toHaveCount(0);
  await expect.poll(async () => (await inStash()).menuItems.toSorted()).toEqual(others);

  // It isn't put back
  await page.reload();
  await expect(choice).not.toBeChecked();
  await expect(page.locator(".top-nav .nav-menu-icon")).toHaveCount(2);
  await expect(item).toHaveCount(0);
  await stash.configure({});
});

test("says what's wrong if there's nothing to show", async ({ page, stash }) => {
  await poseAsPhone(page);
  let answer: object | undefined = { data: { configuration: { ui: {} } } };
  await page.route("**/graphql", (route) => {
    const query = route.request().postDataJSON()?.query;
    if (!answer || query !== "{ configuration { ui } }") return route.fallback();
    return route.fulfill({ json: answer });
  });
  await page.goto(`${stash.url}/vr`);
  await expect(page.getByText("Stash doesn't know which of your videos are VR")).toBeVisible();
  await expect(cover(page)).toHaveCount(0);

  const { tagCreate } = await stash.gql<{ tagCreate: { id: string } }>(
    'mutation { tagCreate(input: { name: "Empty" }) { id } }',
  );
  answer = { data: { configuration: { ui: { vrTag: "Empty" } } } };
  await page.reload();
  await expect(page.getByText('No videos have the tag "Empty" yet.')).toBeVisible();
  await stash.gql("mutation ($id: ID!) { tagDestroy(input: { id: $id }) }", { id: tagCreate.id });

  answer = { errors: [{ message: "Broken" }] };
  await page.reload();
  await expect(page.getByText("Couldn't get your videos.")).toBeVisible();
  answer = undefined;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(start(page)).toBeEnabled();
});

test("goes to Stash's own address for the video if its page can't be shown here", async ({ page, stash }) => {
  await poseAsPhone(page);
  for (const how of ["missing", "throws"]) {
    await page.addInitScript((how) => {
      let api: { loadableComponents: Record<string, unknown> };
      Object.defineProperty(window, "PluginApi", {
        configurable: true,
        get: () => api,
        set: (given) => {
          api = given;
          const broken = () => {
            throw new Error("Changed");
          };
          api.loadableComponents.Scene = async () => (how === "missing" ? {} : { default: broken });
        },
      });
    }, how);
    await page.goto(`${stash.url}/vr`);
    await expect.poll(() => pathOf(page)).toMatch(/^\/scenes\/\d+$/);
    await expect(queue(page)).toHaveCount(2);
    await expect(cover(page)).toHaveCount(0);
  }
});

test("on a computer it says to open it on a phone", async ({ page, stash }) => {
  // There, its user agent says it's a phone
  if (isAndroid(page)) return;
  await page.goto(`${stash.url}/vr`);
  await expect(page.getByRole("heading", { name: "Open this on your phone" })).toBeVisible();
  await expect(page.getByText(`${stash.url}/vr`, { exact: true })).toBeVisible();
  // That address is only for this computer
  const code = page.getByRole("img", { name: "QR code" });
  await expect(code).toHaveCount(0);

  const elsewhere = "http://stash.test";
  await page.route(`${elsewhere}/**`, async (route) => {
    // Stash goes by the host for the addresses of plugins
    const headers = { ...route.request().headers(), host: new URL(elsewhere).host };
    const response = await route.fetch({ url: route.request().url().replace(elsewhere, stash.url), headers });
    await route.fulfill({ response });
  });
  await page.goto(`${elsewhere}/vr`);
  await expect(code).toBeVisible();
  await picture(page, "computer");
  const { data, width, height } = PNG.sync.read(await code.screenshot());
  expect(jsQR(new Uint8ClampedArray(data), width, height)?.data).toBe(`${elsewhere}/vr`);
  await expect(cover(page)).toHaveCount(0);
  await expect(page.locator(".video-js")).toHaveCount(0);
  expect(pathOf(page)).toBe("/vr");
});

test("can be added to the Home Screen, to open there", async ({ page, stash }) => {
  await poseAsPhone(page);
  await page.goto(`${stash.url}/vr`);
  await expect(start(page)).toBeEnabled();
  await picture(page, "cover");
  await page.getByRole("link", { name: "Add to Home Screen" }).click();
  await expect(page.getByRole("heading", { name: "Add to Home Screen" })).toBeVisible();
  await picture(page, "install");
  // An iPhone only goes by what's there from the start
  const html = await (await page.request.get(page.url())).text();
  const at = new URL(/rel="manifest"[^>]* href="([^"]+)"/.exec(html)?.[1] ?? "", page.url());
  const manifest = await (await page.request.get(at.href)).json();
  expect(new URL(manifest.start_url, at).href).toBe(`${stash.url}/vr`);
  expect(new URL(manifest.scope, at).href).toBe(`${stash.url}/`);
  // They'd be refused without the login, which phones don't always give
  const icons = [
    ...manifest.icons.map(({ src }: { src: string }) => src),
    /apple-touch-icon" href="([^"]+)"/.exec(html)?.[1],
  ];
  for (const icon of icons) expect(icon).toMatch(/^data:image\/png;base64,/);
  await page.getByRole("link", { name: "Back to the videos" }).click();
  await expect(start(page)).toBeEnabled();
});

test("adds the plugin's app when it's the page itself that's added to the Home Screen", async ({ page, stash }) => {
  await poseAsPhone(page);
  const manifest = page.locator('link[rel="manifest"]');
  const ours = /\/plugin\/cardboard-vr\/assets\/app\.json$/;
  // An iPhone goes by what the page it loaded has, so that has to be one of the plugin's
  const loaded: string[] = [];
  page.on("request", (request) => {
    if (request.isNavigationRequest()) loaded.push(new URL(request.url()).pathname);
  });
  await page.goto(`${stash.url}/vr/scenes/${stash.stereoId}`);
  await expect(start(page)).toBeEnabled();
  expect(pathOf(page)).toBe(`/vr/scenes/${stash.stereoId}`);
  const from = isAndroid(page) ? `/vr/scenes/${stash.stereoId}` : "/plugin/cardboard-vr/assets/install.html";
  expect(loaded.at(-1)).toBe(from);
  await expect(manifest).toHaveCount(1);
  expect(await manifest.evaluate((link: HTMLLinkElement) => link.href)).toMatch(ours);
  await page.reload();
  await expect(start(page)).toBeEnabled();
  expect(pathOf(page)).toBe(`/vr/scenes/${stash.stereoId}`);
});

test("goes on with the same video there after reloading for a new test build", async ({ page, stash }) => {
  await poseAsPhone(page);
  let version = "0.0.0-dev.1.a";
  await page.route("**/graphql", (route) => {
    if (route.request().postDataJSON()?.query !== "{ plugins { id version } }") return route.fallback();
    return route.fulfill({ json: { data: { plugins: [{ id: "cardboard-vr", version }] } } });
  });
  const cardboard = new CardboardPage(page, stash.url, { videoJs: "", videoJsVr: "" });
  // From as soon as there's a video, or on a busy computer it could be on to the next before it's looked at
  await page.addInitScript(() => {
    const loop = ({ target }: Event) => target instanceof HTMLVideoElement && target.setAttribute("loop", "");
    document.addEventListener("loadstart", loop, { capture: true });
  });
  await page.goto(`${stash.url}/vr`);
  await expect(start(page)).toBeEnabled();
  await findPlayer(page);
  await page.evaluate(() => window.player.muted(true));
  await tapStart(page);
  await cardboard.poll(() => cardboard.presenting()).toBe(true);
  await expect(queue(page)).toHaveCount(2);
  const before = await page.locator(".queue-scene-title").allTextContents();
  const scene = await sceneIn(page);

  version = "0.0.0-dev.2.b";
  await untilReloaded(page);
  await findPlayer(page);
  await cardboard.poll(() => cardboard.presenting()).toBe(true);
  expect(await sceneIn(page)).toBe(scene);
  await expect(page.locator(".queue-scene-title")).toHaveText(before);
  await expect(cover(page)).toBeHidden();
  expect(pathOf(page)).toBe("/vr");
});

test("starts with the video in the address, even if it isn't a VR one", async ({ page, stash }) => {
  await poseAsPhone(page);
  const cardboard = new CardboardPage(page, stash.url, { videoJs: "", videoJsVr: "" });
  for (const [id, queued] of [
    [stash.stereoId, 2],
    [stash.ordinaryId, 3],
  ] as const) {
    await page.goto(`${stash.url}/vr/scenes/${id}`);
    await expect(start(page)).toBeEnabled();
    await findPlayer(page);
    await mute(page);
    expect(await sceneIn(page)).toBe(id);
    await expect(queue(page)).toHaveCount(queued);
    await expect(queue(page).first()).toHaveClass(/current/);
  }
  await tapStart(page);
  await cardboard.poll(() => cardboard.presenting()).toBe(true);
  await cardboard.poll(() => hasPlayed(page)).toBe(true);
  expect(pathOf(page)).toBe(`/vr/scenes/${stash.ordinaryId}`);
  expect(cardboard.errors).toEqual([]);

  await page.goto(`${stash.url}/vr/scenes/999999`);
  await expect(page.getByText("There's no video with the number")).toBeVisible();
  await page.getByRole("link", { name: "All VR videos" }).click();
  await expect(start(page)).toBeEnabled();
  expect(pathOf(page)).toBe("/vr");
});

test("plays markers from their start to their end, going from video to video", async ({ page, stash }) => {
  const { findTags } = await stash.gql<{ findTags: { tags: { id: string }[] } }>("{ findTags { tags { id } } }");
  const make = async (scene_id: string, seconds: number, end_seconds?: number) => {
    const input = { title: `From ${seconds}`, scene_id, seconds, end_seconds, primary_tag_id: findTags.tags[0]?.id };
    const create = "mutation ($input: SceneMarkerCreateInput!) { sceneMarkerCreate(input: $input) { id } }";
    return (await stash.gql<{ sceneMarkerCreate: { id: string } }>(create, { input })).sceneMarkerCreate.id;
  };
  const made = [await make(stash.ordinaryId, 10), await make(stash.sceneId, 1, 2)];
  await poseAsPhone(page);
  const cardboard = new CardboardPage(page, stash.url, { videoJs: "", videoJsVr: "" });
  const time = () => page.evaluate(() => window.player.currentTime());

  // One that isn't in a VR video, and has no end, so it's as long as Stash plays those for
  await page.goto(`${stash.url}/vr/markers/${made[0]}`);
  await expect(start(page)).toBeEnabled();
  await findPlayer(page);
  await mute(page);
  expect(await sceneIn(page)).toBe(stash.ordinaryId);
  await tapStart(page);
  await cardboard.poll(() => cardboard.presenting()).toBe(true);
  await cardboard.poll(time).toBeGreaterThan(9.9);
  expect(await time()).toBeLessThan(25);
  await cardboard.wearHeadset();
  await cardboard.tap(0.3, 0.3);
  await cardboard.wait(500);
  await picture(page, "marker");
  await cardboard.tapTile("left", "main", "Close menu", { cantExit: true, hasQueue: true, playsMarkers: true });
  // It goes on to the one in a VR video by itself once this one's over, though there's more of its video
  await page.evaluate(() => {
    const { player } = window as unknown as { player: { currentTime(to: number): void } };
    player.currentTime(29.5);
  });
  await cardboard.poll(() => sceneIn(page)).toBe(stash.sceneId);
  const paused = () => page.evaluate(() => window.player.paused());
  // It stops at the start of the last, rather than play the rest of its video
  await cardboard.poll(async () => (await paused()) && (await time())).toBeCloseTo(1, 1);
  expect(await cardboard.presenting()).toBe(true);
  expect(pathOf(page)).toBe(`/vr/markers/${made[0]}`);
  expect(cardboard.errors).toEqual([]);

  await page.goto(`${stash.url}/vr/markers`);
  await expect(start(page)).toBeEnabled();
  await cardboard.poll(() => sceneIn(page)).toBe(stash.sceneId);
  await page.goto(`${stash.url}/vr/markers/999999`);
  await expect(page.getByText("There's no marker with the number")).toBeVisible();
  for (const id of made) await stash.gql("mutation ($id: ID!) { sceneMarkerDestroy(id: $id) }", { id });
  await page.getByRole("link", { name: "All markers in VR videos" }).click();
  await expect(page.getByText("There are no markers in your VR videos yet.")).toBeVisible();
  expect(pathOf(page)).toBe("/vr/markers");
});
