import { expect, test } from "./fixtures.ts";
import { lenses, menuOpacity } from "./helpers.ts";

test("uses the lens distance setting, and remembers a headset chosen from the menu", async ({ cardboard }) => {
  cardboard.settings = { lensDistance: 50 };
  await cardboard.open();
  await cardboard.chooseAndEnter("180_LR");
  const closer = async () => (await lenses(cardboard)).toScreen;
  expect(await lenses(cardboard)).toMatchObject({ viewer: "CardboardVrCustom", apart: 0.05, bezel: 0.003 });
  const newer = await closer();

  await cardboard.wearHeadset();
  await cardboard.tap(0.3, 0.3);
  await cardboard.tapTile("left", "main", "More");
  await cardboard.tapTile("left", "more", "Display settings");
  await cardboard.tapTile("left", "display", "Headset: 2015 type");
  expect(await lenses(cardboard)).toMatchObject({ viewer: "CardboardVrCustom", apart: 0.05 });
  const older = await closer();
  expect(older).not.toBe(newer);
  // Changing the distance doesn't change the headset
  const fit = { lensesMm: 50, picturePercent: 100, headset: "CardboardV1" } as const;
  await cardboard.tapTile("left", "display", "Lenses further apart", { fit });
  expect(await lenses(cardboard)).toMatchObject({ apart: 0.051, toScreen: older });
  // The library throws at the next page if this names a viewer it doesn't have
  expect(await cardboard.page.evaluate(() => localStorage.getItem("WEBVR_CARDBOARD_VIEWER"))).toBeNull();

  // Until it's been saved, it counts for more than what Stash has
  await cardboard.wait(3000);
  cardboard.settings = { lensDistance: 60 };
  await cardboard.pressBackArrow();
  await cardboard.enter();
  await cardboard.poll(() => lenses(cardboard)).toMatchObject({ apart: 0.06, toScreen: older });
  expect(cardboard.errors).toEqual([]);
});

test("has no gear, and a tap where it was is like any other", async ({ cardboard }) => {
  await cardboard.open();
  const gear = () =>
    cardboard.page.evaluate(() => {
      const { cardboardUI_ } = window.player.vr().vrDisplay as unknown as {
        cardboardUI_: { gearVertexCount: number; arrowVertexCount: number };
      };
      return [cardboardUI_.gearVertexCount, cardboardUI_.arrowVertexCount > 0];
    });
  await cardboard.chooseAndEnter("180_LR");
  expect(await gear()).toEqual([0, true]);
  // It starts again, and then works out its shapes again
  await cardboard.choose("360");
  await cardboard.poll(() => cardboard.showingOwnCanvas()).toBe(true);
  await cardboard.wait(200);
  expect(await gear()).toEqual([0, true]);
  await cardboard.page.setViewportSize({ width: 800, height: 393 });
  await cardboard.wait(300);
  expect(await gear()).toEqual([0, true]);
  await cardboard.wearHeadset();
  await cardboard.tap(0.5, 0.97);
  await cardboard.wait(100);
  expect(await menuOpacity(cardboard.page)).toBe(1);
  expect(cardboard.errors).toEqual([]);
});

test("lines the picture up with the lenses from the menu, and remembers it", async ({ cardboard }) => {
  cardboard.settings = { lensDistance: 60 };
  await cardboard.open();
  const saved: unknown[] = [];
  cardboard.page.on("request", (request) => {
    const { query = "", variables } = JSON.parse(request.postData() ?? "{}");
    if (query.includes("configurePlugin")) saved.push(variables.input);
  });
  await cardboard.chooseAndEnter("180_LR");
  await cardboard.wearHeadset();
  const before = await lenses(cardboard);
  await cardboard.tap(0.3, 0.3);
  await cardboard.tapTile("left", "main", "More");
  await cardboard.tapTile("left", "more", "Display settings");
  await cardboard.picture("before");

  for (let i = 0; i < 3; i++) await cardboard.tapTile("right", "display", "Lenses further apart");
  expect(await lenses(cardboard)).toMatchObject({ viewer: "CardboardVrCustom", apart: 0.063 });
  await cardboard.poll(() => saved).toEqual([{ lensDistance: 63 }]);

  // Each tap only lands if the picture, the lens correction and what's tapped all go by the same size
  for (let i = 0; i < 10; i++) await cardboard.tapTile(i % 2 ? "left" : "right", "display", "Lens fit: smaller");
  const smaller = await lenses(cardboard);
  expect(smaller.width).toBeCloseTo(before.width / 0.8, 4);
  expect(smaller).toMatchObject({ apart: 0.063, bezel: before.bezel });
  await cardboard.wait(200);
  await cardboard.picture("smaller");

  await cardboard.pressBackArrow();
  cardboard.settings = { lensDistance: 63 };
  await cardboard.enter();
  expect(await lenses(cardboard)).toEqual(smaller);
  await cardboard.wearHeadset();
  await cardboard.tap(0.3, 0.3);
  await cardboard.tapTile("left", "main", "More");
  await cardboard.tapTile("left", "more", "Display settings");
  const fit = { lensesMm: 63, picturePercent: 80 };
  await cardboard.tapTile("left", "display", "Lens fit: normal", { fit });
  expect((await lenses(cardboard)).width).toBeCloseTo(before.width, 4);
  expect(cardboard.errors).toEqual([]);
});
