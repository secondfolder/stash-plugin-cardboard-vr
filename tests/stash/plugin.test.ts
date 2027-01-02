import { narrowed } from "../../src/saved-filters.ts";
import { CardboardPage, picture, poseAsPhone } from "../render/fixtures.ts";
import { expect, findPlayer, hasPlayed, sceneIn, tapVrButton, test, untilReloaded } from "./fixtures.ts";

test("Stash loads the plugin, and Cardboard mode draws and leaves cleanly", async ({ page, stash }) => {
  await poseAsPhone(page);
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
  await cardboard.poll(() => cardboard.presenting()).toBe(true);
  await cardboard.expectBothEyes();
  await expect(page.locator(".vjs-control-bar")).toBeHidden();
  // Stash's own pause button comes up when it's paused, which any button on a gamepad does
  await page.evaluate(() => document.querySelector(".video-js")?.classList.add("vjs-touch-enabled"));
  await page.evaluate(() => (window.player as unknown as { pause(): void }).pause());
  await expect(page.locator(".vjs-big-button-group")).toBeHidden();
  await page.evaluate(() => window.player.play());

  // Upright, the picture's turned, with nothing of Stash's over it
  await page.setViewportSize({ width: 393, height: 852 });
  await cardboard.poll(() => cardboard.coloursAt([0.5, 0.25], [0.5, 0.75])).toEqual(["red", "blue"]);
  const onTop = () => page.evaluate(() => document.elementFromPoint(innerWidth / 2, innerHeight - 10)?.closest("nav"));
  expect(await onTop()).toBeNull();
  await picture(page, "upright");
  await page.setViewportSize({ width: 852, height: 393 });

  await cardboard.pressBackArrow();
  expect(await cardboard.pageState()).toEqual(before);
  expect(cardboard.errors).toEqual([]);
});

test("everything can be tapped with the phone upright, even for a long video", async ({ page, stash }) => {
  await poseAsPhone(page);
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
  const click = (selector: string) => page.locator(selector).click();
  const fits = async (selector: string) => {
    const bar = await page.locator(".vjs-control-bar").boundingBox();
    const button = await page.locator(selector).boundingBox();
    if (!bar || !button) throw new Error("The control bar isn't showing");
    expect(button.width).toBeGreaterThan(20);
    expect(button.x + button.width).toBeLessThanOrEqual(bar.x + bar.width + 0.5);
  };
  await fits(".vjs-fullscreen-control");
  await picture(page, "off");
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
  await picture(page, "menu");
  await click(".vjs-vr-selector .vjs-menu-item:has-text('180 LR')");
  await cardboard.poll(() => cardboard.presenting()).toBe(true);
  await cardboard.pressBackArrow();
  await cardboard.poll(() => cardboard.presenting()).toBe(false);

  await page.evaluate(() => window.player.userActive(true));
  await picture(page, "bar");
  await expect(page.locator(".vjs-button-vr")).toBeHidden();
  await fits(".vjs-vr-selector");
  await click(".vjs-vr-selector > button");
  await cardboard.poll(() => cardboard.presenting()).toBe(true);
  expect(cardboard.errors).toEqual([]);
});

test("one tap goes in, and asks for the kind of VR if there's no telling", async ({ page, stash }) => {
  await poseAsPhone(page);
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
  await cardboard.poll(() => cardboard.presenting()).toBe(true);
  await cardboard.poll(projection).toBe("180_LR");
  await expect(page.locator(".vjs-vr-selector .vjs-selected")).toContainText("180 LR");

  // One that's too plain to tell. Without the phone's motion there's no menu to choose from
  await tapDetect(stash.sceneId);
  await cardboard.poll(() => cardboard.presenting()).toBe(true);
  // How long it looks for. Polling alone may not get that far by the page's clock on a busy computer
  await cardboard.wait(6000);
  await cardboard.poll(() => page.getByText("Couldn't recognise the video type").isVisible()).toBe(true);

  await tapDetect(stash.sceneId);
  // A phone's always moving. If the first the page hears of it is after it's done looking, it takes it that there's no
  // motion, and there's no menu
  await Promise.all([cardboard.turnHead(0), cardboard.poll(() => cardboard.presenting()).toBe(true)]);
  await cardboard.wearHeadset();
  await picture(page, "identifying");
  await cardboard.wait(6000);
  await cardboard.poll(() => cardboard.menuIsShowing()).toBe(true);
  await picture(page, "unsure");
  await cardboard.stareAt("unsure", "360°");
  await cardboard.poll(projection).toBe("360");

  // It isn't asked again
  await cardboard.pressBackArrow();
  await tap();
  await cardboard.poll(() => cardboard.presenting()).toBe(true);
  expect(await projection()).toBe("360");

  // Its tags can say, and then there's nothing to ask
  type Tags = { findScene: { tags: { id: string }[] } };
  const before = (await stash.gql<Tags>(`{ findScene(id: ${stash.sceneId}) { tags { id } } }`)).findScene.tags;
  const tagWith = (ids: string[]) =>
    stash.gql("mutation ($input: SceneUpdateInput!) { sceneUpdate(input: $input) { id } }", {
      input: { id: stash.sceneId, tag_ids: ids },
    });
  const old = before.map(({ id }) => id);
  const added: string[] = [];
  for (const name of ["Fisheye", "200°"]) {
    const { tagCreate } = await stash.gql<{ tagCreate: { id: string } }>(
      "mutation ($name: String!) { tagCreate(input: { name: $name }) { id } }",
      { name },
    );
    added.push(tagCreate.id);
  }
  await tagWith([...old, ...added]);
  try {
    await tapDetect(stash.sceneId);
    await Promise.all([cardboard.turnHead(0), cardboard.poll(() => cardboard.presenting()).toBe(true)]);
    await cardboard.wearHeadset();
    await cardboard.wait(6000);
    expect(await cardboard.menuIsShowing()).toBe(false);
    const because = { reason: "" };
    const detected = { screening: "Fisheye200 LR", shape: because, layout: because } as const;
    const status = { screening: detected.screening, detected };
    await cardboard.flick(0, 20);
    await cardboard.stareAt("main", "More");
    await cardboard.stareAt("more", "Video type");
    await picture(page, "detected");
    await cardboard.stareAt("kind", "More types", status);
    await picture(page, "more types");
    await cardboard.stareAt("moreKinds", "Fisheye 220°", status);
    await cardboard.wait(500);
    await picture(page, "chosen");
  } finally {
    await tagWith(old);
    for (const id of added) await stash.gql("mutation ($id: ID!) { tagDestroy(input: { id: $id }) }", { id });
  }
  expect(cardboard.errors).toEqual([]);
});

test("starts with a guess while it's still loading, and changes it if it was wrong", async ({ page, stash }) => {
  await stash.generateSprites();
  await poseAsPhone(page);
  // The name's wrong, the video's frames can't be read, and the sprites come late
  await page.addInitScript(() => {
    const { drawImage } = CanvasRenderingContext2D.prototype;
    CanvasRenderingContext2D.prototype.drawImage = function (...args: unknown[]) {
      if (!(args[0] instanceof HTMLVideoElement)) Reflect.apply(drawImage, this, args);
    };
    // The plugin does this once it knows about the scene, which is what it has to guess by
    const { decode } = HTMLImageElement.prototype;
    HTMLImageElement.prototype.decode = function () {
      if (this.src.includes("_sprite.jpg")) document.documentElement.dataset.sceneKnown = "";
      return decode.call(this);
    };
  });
  await page.route("**/graphql", async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replaceAll("stereo.webm", "stereo_TB.webm");
    await route.fulfill({ response, body });
  });
  let sendSprites = () => {};
  const guessed = new Promise<void>((resolve) => {
    sendSprites = resolve;
  });
  await page.route(/_sprite\.jpg/, async (route) => {
    await guessed;
    await route.continue();
  });
  const cardboard = new CardboardPage(page, stash.url, { videoJs: "", videoJsVr: "" });
  await page.goto(`${stash.url}/scenes/${stash.stereoId}`);
  await page.locator(".cardboard-vr-one-button .vjs-vr-selector > button").waitFor({ state: "attached" });
  await page.locator("[data-scene-known]").waitFor({ state: "attached" });
  const guess = await page.evaluate(async () => {
    const element = document.getElementById("VideoJsPlayer") as unknown as { player: Window["player"] };
    window.player = element.player;
    window.player.muted(true);
    window.player.loop(true);
    document.querySelector<HTMLElement>(".vjs-vr-selector > button")?.click();
    const projection = () => window.player.vr().currentProjection_;
    while (!["360_TB", "180_LR"].includes(projection())) await new Promise((resolve) => setTimeout(resolve, 10));
    return projection();
  });
  const projection = () => page.evaluate(() => window.player.vr().currentProjection_);
  // However long that took, it was before the sprites came
  expect(guess).toBe("360_TB");
  await cardboard.poll(() => cardboard.presenting()).toBe(true);
  await cardboard.wait(300);
  await picture(page, "identifying");
  sendSprites();
  await cardboard.poll(projection).toBe("180_LR");
  await cardboard.poll(() => cardboard.showingOwnCanvas()).toBe(true);
  await cardboard.wait(300);
  await picture(page, "changed");
  expect(await cardboard.presenting()).toBe(true);
  expect(cardboard.errors).toEqual([]);
});

test("shows ordinary videos on a big screen when asked to, and goes on to the next video", async ({ page, stash }) => {
  await poseAsPhone(page);
  const { ordinaryId, stereoId } = stash;
  const cardboard = new CardboardPage(page, stash.url, { videoJs: "", videoJsVr: "" });
  const open = async () => {
    await page.goto(`${stash.url}/scenes/${ordinaryId}?qs=${ordinaryId}&qs=${stereoId}`);
    await page.locator(".video-js .vjs-control-bar").waitFor({ state: "attached" });
  };
  await open();
  await cardboard.wait(1000);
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
  await cardboard.poll(() => cardboard.presenting()).toBe(true);
  expect(await projection()).toBe("360");
  // The dark around the screen
  await cardboard.poll(() => cardboard.colours(0.07, 0.93)).toEqual(["black", "black"]);
  await picture(page, "screen");

  await cardboard.wearHeadset();
  await cardboard.flick(0, 20);
  await picture(page, "menu");
  await cardboard.stareAt("main", "Next", { hasQueue: true, hasNext: true, hasPrevious: true });
  await cardboard.poll(projection).toBe("180_LR");
  await cardboard.poll(() => cardboard.showingOwnCanvas()).toBe(true);
  expect(await cardboard.presenting()).toBe(true);
  await cardboard.poll(() => hasPlayed(page)).toBe(true);
  await picture(page, "next");

  const scene = () => page.evaluate(() => /scene\/(\d+)/.exec(document.querySelector("video")?.currentSrc ?? "")?.[1]);
  await cardboard.pushStick(0, -1);
  await cardboard.poll(scene).toBe(ordinaryId);
  await cardboard.wait(500);
  await cardboard.pushStick(0, 0);
  await cardboard.poll(projection).toBe("360");
  await cardboard.wait(300);
  await cardboard.pushStick(0, 1);
  await cardboard.poll(scene).toBe(stereoId);
  await stash.configure({});
  expect(cardboard.errors).toEqual([]);
});

test("goes to another video in the queue", async ({ page, stash }) => {
  await stash.configure({ allVideos: true });
  await poseAsPhone(page);
  const cardboard = new CardboardPage(page, stash.url, { videoJs: "", videoJsVr: "" });
  const ids = [stash.stereoId, stash.sceneId, stash.ordinaryId];
  let load = () => {};
  const held = new Promise<void>((resolve) => {
    load = resolve;
  });
  await page.route(/\/scene\/\d+\/stream/, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(`${stash.url}/scenes/${stash.stereoId}?${ids.map((id) => `qs=${id}`).join("&")}`);
  await findPlayer(page);
  await tapVrButton(page);
  await cardboard.poll(() => cardboard.presenting()).toBe(true);
  await cardboard.wearHeadset();
  await cardboard.tap(0.3, 0.3);
  // The VR player starts again once the video loads, with the menu still there to choose from
  load();
  await cardboard
    .poll(() =>
      page.evaluate(() => (document.querySelector("video")?.readyState ?? 0) >= HTMLMediaElement.HAVE_FUTURE_DATA),
    )
    .toBe(true);
  await cardboard.wait(300);
  await cardboard.poll(() => cardboard.showingOwnCanvas()).toBe(true);
  expect(await cardboard.menuIsShowing()).toBe(true);
  await cardboard.tapTile("left", "main", "More", { hasQueue: true, hasNext: true });
  await cardboard.tapTile("left", "more", "Queue", { hasQueue: true });
  const titles = await page.locator(".queue-scene-title").allTextContents();
  const items = titles.map((title, i) => ({ number: i + 1, title, current: false }));
  await cardboard.wait(1000);
  await picture(page, "queue");
  await cardboard.tapTile("right", "queue", `3. ${titles[2]}`, { queue: { items, offset: 0 } });
  await cardboard.poll(() => sceneIn(page)).toBe(ids[2]);
  await cardboard.poll(() => cardboard.showingOwnCanvas()).toBe(true);
  await cardboard.poll(() => hasPlayed(page)).toBe(true);
  expect(await cardboard.presenting()).toBe(true);
  await stash.configure({});
  expect(cardboard.errors).toEqual([]);
});

test("narrows a saved filter down to VR videos as it says, though it's about tags too", async ({ stash }) => {
  type Made = { tagCreate: { id: string } };
  const make = async (name: string) =>
    (await stash.gql<Made>(`mutation { tagCreate(input: { name: "${name}" }) { id } }`)).tagCreate.id;
  type Tagged = { findScenes: { scenes: { id: string; tags: { id: string }[] }[] } };
  const all = async (filter: object) => {
    const query =
      "query ($filter: SceneFilterType) { findScenes(scene_filter: $filter) { scenes { id tags { id } } } }";
    return (await stash.gql<Tagged>(query, { filter })).findScenes.scenes;
  };
  const [vr = ""] = (await all({})).find(({ id }) => id === stash.sceneId)?.tags.map(({ id }) => id) ?? [];
  const [beach, sea] = [await make("Beach"), await make("Sea")];
  const tag = (id: string, tag_ids: string[]) =>
    stash.gql("mutation ($input: SceneUpdateInput!) { sceneUpdate(input: $input) { id } }", { input: { id, tag_ids } });
  // VR with one, VR with the other, and one that isn't with both
  await tag(stash.sceneId, [vr, beach]);
  await tag(stash.stereoId, [vr, sea]);
  await tag(stash.ordinaryId, [beach, sea]);

  const rule = (value: string[], excludes: string[] = [], modifier = "INCLUDES") => ({
    tags: { value, excludes, modifier, depth: 0 },
  });
  const rules = [
    rule([beach]),
    rule([beach, sea]),
    rule([beach, sea], [], "INCLUDES_ALL"),
    rule([beach], [sea]),
    rule([], [beach]),
    rule([], [], "NOT_NULL"),
    rule([], [], "IS_NULL"),
  ];
  for (const filter of rules) {
    const found = await all(filter);
    for (const has of [true, false]) {
      const should = found.filter(({ tags }) => tags.some(({ id }) => id === vr) === has).map(({ id }) => id);
      const does = (await all(narrowed(filter, {}, { tag: vr, has }))).map(({ id }) => id);
      expect(does.sort(), JSON.stringify({ filter, has })).toEqual(should.sort());
    }
  }
  await tag(stash.sceneId, [vr]);
  await tag(stash.stereoId, [vr]);
  await tag(stash.ordinaryId, []);
});

test("finds what Stash does for a filter that's saved in it", async ({ page, stash }) => {
  const pattern = "pattern.webm";
  const rules = {
    path: { value: pattern, modifier: "INCLUDES" },
    duration: { value: { value: 0 }, modifier: "GREATER_THAN" },
    created_at: { value: { value: "2020-01-02 03:04" }, modifier: "GREATER_THAN" },
    performers: { value: { items: [], excluded: [] }, modifier: "IS_NULL" },
    tags: { value: { items: [], excluded: [], depth: 0 }, modifier: "NOT_NULL" },
    resolution: { value: "144p", modifier: "GREATER_THAN" },
    orientation: { value: ["Landscape", "Square"], modifier: "EQUALS" },
    organized: { value: "false", modifier: "EQUALS" },
    has_markers: { value: "false", modifier: "EQUALS" },
    rating100: { value: {}, modifier: "IS_NULL" },
    galleries: { value: [], modifier: "IS_NULL" },
    captions: { value: "English", modifier: "EXCLUDES" },
    stash_id_endpoint: { value: { endpoint: "", stashID: "" }, modifier: "IS_NULL" },
  };
  await stash.gql("mutation ($input: SaveFilterInput!) { saveFilter(input: $input) { id } }", {
    input: { mode: "SCENES", name: "Only one", find_filter: { sort: "title", direction: "ASC" }, object_filter: rules },
  });
  await stash.configure({ allVideos: true });
  await poseAsPhone(page);
  const cardboard = new CardboardPage(page, stash.url, { videoJs: "", videoJsVr: "" });
  await page.goto(`${stash.url}/scenes/${stash.ordinaryId}`);
  await findPlayer(page);
  await tapVrButton(page);
  await cardboard.poll(() => cardboard.presenting()).toBe(true);
  await cardboard.wearHeadset();
  await cardboard.tap(0.3, 0.3);
  await cardboard.tapTile("left", "main", "More");
  await cardboard.untilAnswered("findScenes(", () =>
    cardboard.tapTile("left", "more", "Browse", { screening: "Screen" }),
  );
  await cardboard.untilAnswered("findSavedFilters", () => cardboard.tapTile("left", "browse", "Saved filters"));
  await cardboard.wait(300);
  const saved = { filters: [{ id: "", name: "Only one" }], offset: 0 };
  const answer = page.waitForResponse((each) => !!each.request().postData()?.includes("findScenes("));
  await cardboard.tapTile("left", "saved", "Only one", { saved });
  const { data, errors } = await (await answer).json();
  expect(errors).toBeUndefined();
  expect(data.findScenes.scenes.map(({ id }: { id: string }) => id)).toEqual([stash.sceneId]);
  await cardboard.wait(1000);
  await picture(page, "saved filter");
  expect(cardboard.errors).toEqual([]);
});

test("plays a marker found with a filter that's saved in Stash, and then the whole video", async ({ page, stash }) => {
  const { findTags } = await stash.gql<{ findTags: { tags: { id: string; name: string }[] } }>(
    "{ findTags { tags { id name } } }",
  );
  const vr = findTags.tags.find(({ name }) => name === "VR")?.id ?? "";
  const make = async (title: string, seconds: number) => {
    const input = { title, scene_id: stash.sceneId, seconds, end_seconds: seconds + 1, primary_tag_id: vr };
    const create = "mutation ($input: SceneMarkerCreateInput!) { sceneMarkerCreate(input: $input) { id } }";
    return (await stash.gql<{ sceneMarkerCreate: { id: string } }>(create, { input })).sceneMarkerCreate.id;
  };
  const made = [await make("Early", 0.5), await make("Late", 2)];
  const chosen = (id: string) => ({
    value: { items: [{ id, label: "" }], excluded: [], depth: 0 },
    modifier: "INCLUDES",
  });
  const rules = {
    tags: chosen(vr),
    scene_tags: chosen(vr),
    scenes: { value: [{ id: stash.sceneId, label: "" }], modifier: "INCLUDES" },
    performers: { value: { items: [], excluded: [] }, modifier: "IS_NULL" },
    duration: { value: { value: 0.5 }, modifier: "GREATER_THAN" },
    created_at: { value: { value: "2020-01-02 03:04" }, modifier: "GREATER_THAN" },
    scene_created_at: { value: { value: "2020-01-02 03:04" }, modifier: "GREATER_THAN" },
  };
  await stash.gql("mutation ($input: SaveFilterInput!) { saveFilter(input: $input) { id } }", {
    input: {
      ...{ mode: "SCENE_MARKERS", name: "Both", object_filter: rules },
      find_filter: { sort: "title", direction: "DESC" },
    },
  });
  await stash.configure({ allVideos: true });
  await poseAsPhone(page);
  const cardboard = new CardboardPage(page, stash.url, { videoJs: "", videoJsVr: "" });
  await page.goto(`${stash.url}/scenes/${stash.ordinaryId}`);
  await findPlayer(page);
  await tapVrButton(page);
  await cardboard.poll(() => cardboard.presenting()).toBe(true);
  await cardboard.wearHeadset();
  await cardboard.tap(0.3, 0.3);
  await cardboard.tapTile("left", "main", "More");
  await cardboard.untilAnswered("findScenes(", () =>
    cardboard.tapTile("left", "more", "Browse", { screening: "Screen" }),
  );
  await cardboard.untilAnswered("findSceneMarkers(", () => cardboard.tapTile("left", "browse", "Markers"));
  await cardboard.untilAnswered("findSavedFilters", () => cardboard.tapTile("left", "browse", "Saved filters"));
  await cardboard.wait(300);
  const answer = page.waitForResponse((each) => !!each.request().postData()?.includes("findSceneMarkers("));
  const saved = { filters: [{ id: "", name: "Both" }], offset: 0 };
  await cardboard.tapTile("left", "saved", "Both", { saved });
  const { data, errors } = await (await answer).json();
  expect(errors).toBeUndefined();
  expect(data.findSceneMarkers.scene_markers.map(({ id }: { id: string }) => id)).toEqual(made.toReversed());
  await cardboard.wait(1000);
  await picture(page, "markers");

  const items = ["Late", "Early"].map((title) => ({ id: "", title, vr: true }));
  await cardboard.tapTile("right", "browse", "Early", { browse: { items, from: 0, offset: 0 } });
  await cardboard.poll(() => sceneIn(page)).toBe(stash.sceneId);
  await cardboard.poll(() => cardboard.showingOwnCanvas()).toBe(true);
  const state = () => page.evaluate(() => ({ paused: window.player.paused(), time: window.player.currentTime() }));
  // It's the last of them, so then it waits at its start
  await cardboard.poll(async () => (await state()).paused && (await state()).time).toBeCloseTo(0.5, 1);
  expect(await cardboard.presenting()).toBe(true);

  await cardboard.moveHead({ to: [0, 0], ms: 300 });
  await cardboard.tap(0.3, 0.3);
  const status = { hasQueue: true, hasPrevious: true, playsMarkers: true, paused: true };
  await cardboard.tapTile("left", "main", "Watch the whole video", status);
  await cardboard.tapTile("left", "main", "Play", { paused: true });
  await cardboard.poll(async () => (await state()).time).toBeGreaterThan(1.8);
  for (const id of made) await stash.gql("mutation ($id: ID!) { sceneMarkerDestroy(id: $id) }", { id });
  expect(cardboard.errors).toEqual([]);
});

test("goes to a video found by browsing, with the rest as the queue", async ({ page, stash }) => {
  await stash.configure({ allVideos: true });
  await poseAsPhone(page);
  const cardboard = new CardboardPage(page, stash.url, { videoJs: "", videoJsVr: "" });
  await page.goto(`${stash.url}/scenes/${stash.ordinaryId}`);
  await findPlayer(page);
  await tapVrButton(page);
  await cardboard.poll(() => cardboard.presenting()).toBe(true);
  await cardboard.wearHeadset();
  await cardboard.tap(0.3, 0.3);
  await cardboard.tapTile("left", "main", "More");
  // Only those with the VR tag, to start with
  await cardboard.untilAnswered("findScenes(", () =>
    cardboard.tapTile("left", "more", "Browse", { screening: "Screen" }),
  );
  await cardboard.tapTile("left", "browse", "Filter & sort");
  await cardboard.wait(300);
  await picture(page, "filter");
  await cardboard.untilAnswered("findScenes(", () => cardboard.tapTile("left", "filter", "A to Z"));
  await cardboard.tapTile("left", "filter", "Back");
  const items = ["pattern.webm", "stereo.webm"].map((title) => ({ id: "", title, vr: true }));
  await cardboard.wait(1000);
  await picture(page, "browse");
  const browse = { items, from: 0, offset: 0 };
  await cardboard.tapTile("right", "browse", "stereo.webm", { browse });
  await cardboard.poll(() => sceneIn(page)).toBe(stash.stereoId);
  await cardboard.poll(() => cardboard.showingOwnCanvas()).toBe(true);
  await cardboard.poll(() => hasPlayed(page)).toBe(true);
  await cardboard.poll(() => page.evaluate(() => window.player.vr().currentProjection_)).toBe("180_LR");
  expect(await cardboard.presenting()).toBe(true);
  await expect(page.locator(".queue-scene-title")).toHaveText(["pattern.webm", "stereo.webm"]);
  await stash.configure({});
  expect(cardboard.errors).toEqual([]);
});

test("reloads for a new test build, and goes on where it was", async ({ page, stash }) => {
  await stash.configure({ allVideos: true });
  await poseAsPhone(page);
  let version = "0.0.0-dev.1.a";
  await page.route("**/graphql", (route) => {
    if (route.request().postDataJSON()?.query !== "{ plugins { id version } }") return route.fallback();
    return route.fulfill({ json: { data: { plugins: [{ id: "cardboard-vr", version }] } } });
  });
  const cardboard = new CardboardPage(page, stash.url, { videoJs: "", videoJsVr: "" });
  await page.goto(`${stash.url}/scenes/${stash.ordinaryId}`);
  await findPlayer(page);
  await tapVrButton(page);
  await cardboard.poll(() => cardboard.presenting()).toBe(true);
  await page.evaluate(() => (window.player.currentTime as (to: number) => void)(20));
  await cardboard.wait(500);

  version = "0.0.0-dev.2.b";
  await untilReloaded(page);
  await findPlayer(page);
  await cardboard.poll(() => cardboard.presenting()).toBe(true);
  await cardboard.poll(() => cardboard.showingOwnCanvas()).toBe(true);
  expect(await page.evaluate(() => window.player.vr().currentProjection_)).toBe("360");
  await cardboard.poll(() => hasPlayed(page)).toBe(true);
  // It may start from the beginning, and then be put back
  const time = () => page.evaluate(() => window.player.currentTime());
  await cardboard.poll(time).toBeGreaterThanOrEqual(20);
  expect(await time()).toBeLessThan(35);
  await picture(page, "resumed");
  await stash.configure({});
  expect(cardboard.errors).toEqual([]);
});

test("plays a video that's stuck from the start, and stays in Cardboard mode", async ({ page, stash }) => {
  await stash.configure({ allVideos: true });
  await poseAsPhone(page);
  const cardboard = new CardboardPage(page, stash.url, { videoJs: "", videoJsVr: "" });
  await page.goto(`${stash.url}/scenes/${stash.ordinaryId}`);
  await findPlayer(page);
  await tapVrButton(page);
  await cardboard.poll(() => cardboard.presenting()).toBe(true);
  await cardboard.wearHeadset();
  await page.evaluate(() => {
    const video = document.querySelector("video");
    if (!video) return;
    video.currentTime = 20;
    // It has everything it needs, so it's not the connection that's slow
    const stuck = {
      seeking: true,
      currentTime: 20,
      networkState: HTMLMediaElement.NETWORK_IDLE,
      buffered: { length: 1, start: () => 0, end: () => 60 },
    };
    for (const [name, value] of Object.entries(stuck)) {
      Object.defineProperty(video, name, { value, configurable: true });
    }
    const recover = () => {
      for (const name of Object.keys(stuck)) Reflect.deleteProperty(video, name);
    };
    video.addEventListener("emptied", recover, { once: true });
  });
  await cardboard.wait(4200);
  await cardboard.poll(() => cardboard.menuIsShowing()).toBe(true);
  await picture(page, "stuck");
  // Stash could also convert it, but not surely soon enough to do so without asking
  await cardboard.tapTile("left", "stuck", "Play from the start", { canKeepPlace: true });
  await cardboard.poll(() => cardboard.menuIsShowing()).toBe(false);
  await cardboard.poll(() => hasPlayed(page)).toBe(true);
  await cardboard.poll(() => cardboard.showingOwnCanvas()).toBe(true);
  // Long enough for anything that would put it back
  await cardboard.wait(1000);
  expect(await page.evaluate(() => window.player.currentTime())).toBeLessThan(15);
  expect(await cardboard.presenting()).toBe(true);
  await stash.configure({});
  expect(cardboard.errors).toEqual([]);
});

test("has Stash convert a type of file that the browser says it can't play, without waiting for it", async ({
  page,
  stash,
}) => {
  await poseAsPhone(page);
  await page.addInitScript(() => {
    const { canPlayType } = HTMLMediaElement.prototype;
    HTMLMediaElement.prototype.canPlayType = function (type) {
      return type === "video/webm" ? "" : canPlayType.call(this, type);
    };
  });
  // As in Safari, which loads all of it before it says so
  await page.route(/\/scene\/\d+\/stream(\?|$)/, (route) =>
    route.request().headers().range === "bytes=0-0" ? route.continue() : undefined,
  );
  // Stash gives Safari the second of these. The tests' Chrome can't play the first, so that gets the original for it
  const converted: URL[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (/\/stream\.(mp4|m3u8)$/.test(url.pathname)) converted.push(url);
  });
  await page.route(/\/scene\/\d+\/stream\.mp4/, (route) => {
    const url = route.request().url();
    return route.continue({ url: url.replace(/\/stream\.mp4.*/, "/stream") });
  });
  const cardboard = new CardboardPage(page, stash.url, { videoJs: "", videoJsVr: "" });
  await page.goto(`${stash.url}/scenes/${stash.sceneId}`);
  await findPlayer(page);
  await page.evaluate(() => (window.player as unknown as { currentTime(to: number): void }).currentTime(2));
  await tapVrButton(page);
  await cardboard.poll(() => cardboard.presenting()).toBe(true);
  await cardboard.poll(() => converted.length).toBeGreaterThan(0);
  // From where it was, which is only in the address of the first kind
  expect(converted[0]?.search.replace(/.*start=/, "")).toBe(
    converted[0]?.pathname.endsWith(".mp4") ? "2" : "?resolution=ORIGINAL",
  );
  await cardboard.poll(() => hasPlayed(page)).toBe(true);
  expect(await cardboard.presenting()).toBe(true);
  expect(cardboard.errors).toEqual([]);
});

test("saves the distance between lenses in Stash's settings, and leaves the others alone", async ({ page, stash }) => {
  await stash.configure({ allVideos: true, lensDistance: 60, addedToMenu: true });
  await poseAsPhone(page);
  const cardboard = new CardboardPage(page, stash.url, { videoJs: "", videoJsVr: "" });
  await page.goto(`${stash.url}/scenes/${stash.stereoId}`);
  await page.locator(".vjs-vr-selector").waitFor({ state: "attached" });
  await page.evaluate(() => {
    window.player = (document.getElementById("VideoJsPlayer") as unknown as { player: Window["player"] }).player;
    window.player.muted(true);
  });
  await cardboard.untilAnswered("plugins(include", () =>
    page.evaluate(() => {
      const items = [...document.querySelectorAll<HTMLElement>(".vjs-vr-selector .vjs-menu-item")];
      items.find((item) => item.textContent?.includes("180 LR"))?.click();
    }),
  );
  await cardboard.poll(() => cardboard.presenting()).toBe(true);
  await cardboard.wearHeadset();
  await cardboard.tap(0.3, 0.3);
  await cardboard.tapTile("left", "main", "More");
  await cardboard.tapTile("left", "more", "Display settings");
  await cardboard.untilAnswered("configurePlugin", async () => {
    await cardboard.tapTile("right", "display", "Lenses further apart");
    await cardboard.wait(1000);
  });
  const saved = await page.evaluate(async () => {
    const query = '{ configuration { plugins(include: ["cardboard-vr"]) } }';
    const headers = { "content-type": "application/json" };
    const response = await fetch("/graphql", { method: "POST", headers, body: JSON.stringify({ query }) });
    return (await response.json()).data.configuration.plugins["cardboard-vr"];
  });
  expect(saved).toEqual({ allVideos: true, lensDistance: 61, addedToMenu: true });
  await stash.configure({});
  expect(cardboard.errors).toEqual([]);
});

test("adds to the O count and takes it back, and rates it", async ({ page, stash }) => {
  await poseAsPhone(page);
  const asking = new Set<unknown>();
  page.on("request", (request) => request.postData()?.includes("scene_markers { seconds") && asking.add(request));
  page.on("requestfinished", (request) => asking.delete(request));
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
  await cardboard.poll(() => cardboard.presenting()).toBe(true);
  // It can't add to a scene it doesn't know yet
  await cardboard.poll(() => asking.size).toBe(0);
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
  await cardboard.untilAnswered("sceneAddO", () => cardboard.tapTile("left", "more", "Add to O count"));
  expect(await count()).toBe(before + 1);
  await picture(page, "added");
  await cardboard.untilAnswered("sceneDeleteO", () =>
    cardboard.tapTile("left", "more", "Remove from O count", { addedO: true }),
  );
  expect(await count()).toBe(before);
  await picture(page, "removed");

  type Rated = { findScene: { rating100: number | null } };
  const rating = async () =>
    (await stash.gql<Rated>(`{ findScene(id: ${stash.sceneId}) { rating100 } }`)).findScene.rating100;
  await cardboard.tapTile("left", "more", "Rate");
  await cardboard.untilAnswered("sceneUpdate", () => cardboard.tapTile("left", "rate", "4 stars"));
  expect(await rating()).toBe(80);
  await picture(page, "rated");
  await cardboard.untilAnswered("sceneUpdate", () => cardboard.tapTile("left", "rate", "No rating", { rating: 80 }));
  expect(await rating()).toBeNull();
  expect(cardboard.errors).toEqual([]);
});

test("plays it in the quality that's chosen from the menu", async ({ page, stash }) => {
  await poseAsPhone(page);
  const cardboard = new CardboardPage(page, stash.url, { videoJs: "", videoJsVr: "" });
  await page.goto(`${stash.url}/scenes/${stash.sceneId}`);
  await findPlayer(page);
  await page.evaluate(() => window.player.loop(true));
  await tapVrButton(page);
  await cardboard.poll(() => cardboard.presenting()).toBe(true);
  await cardboard.wearHeadset();
  await cardboard.tap(0.3, 0.3);
  await cardboard.tapTile("left", "main", "More");
  await picture(page, "more");
  await cardboard.tapTile("left", "more", "Quality");
  await cardboard.wait(300);
  await picture(page, "quality");
  // Not every browser here can play it, so it's only whether it's asked for
  const asked = page.waitForRequest(/\/stream\.(mp4|m3u8)/);
  await cardboard.tapTile("left", "quality", "Original size, converted");
  await asked;
  expect(await cardboard.presenting()).toBe(true);
});
