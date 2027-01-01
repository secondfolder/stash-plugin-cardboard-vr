import { expect, test } from "./fixtures.ts";
import { lenses } from "./helpers.ts";

test("uses the lens distance setting, and remembers a viewer chosen from the gear", async ({ cardboard }) => {
  cardboard.settings = { lensDistance: 50 };
  await cardboard.open();
  await cardboard.chooseAndEnter("180_LR");
  expect(await lenses(cardboard)).toMatchObject({ viewer: "CardboardVrCustom", apart: 0.05, bezel: 0.003 });

  const pick = (label: string) =>
    cardboard.page.evaluate((label) => {
      const selector = window.player.vr().vrDisplay.viewerSelector_;
      selector.show(document.body);
      const choice = [...selector.dialog.querySelectorAll("label")].find((l) => l.textContent?.includes(label));
      const chosenBefore = selector.dialog.querySelector<HTMLInputElement>("input:checked")?.value;
      choice?.closest("div")?.querySelector("input")?.click();
      [...selector.dialog.querySelectorAll("button")].find((b) => b.textContent === "Save")?.click();
      return chosenBefore;
    }, label);
  expect(await pick("2014")).toBe("CardboardVrCustom");
  expect(await lenses(cardboard)).toMatchObject({ viewer: "CardboardV1" });
  // The library throws at the next page if this names a viewer it doesn't have
  expect(await cardboard.page.evaluate(() => localStorage.getItem("WEBVR_CARDBOARD_VIEWER"))).toBeNull();

  await cardboard.pressBackArrow();
  await cardboard.enter();
  expect(await lenses(cardboard)).toMatchObject({ viewer: "CardboardV1" });

  // A new lens distance is meant to be used
  cardboard.settings = { lensDistance: 60 };
  await cardboard.pressBackArrow();
  await cardboard.enter();
  await cardboard.poll(() => lenses(cardboard)).toMatchObject({ viewer: "CardboardVrCustom", apart: 0.06 });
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
  for (let i = 0; i < 10; i++) await cardboard.tapTile(i % 2 ? "left" : "right", "display", "Smaller picture");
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
  await cardboard.tapTile("left", "display", "Normal picture", { fit });
  expect((await lenses(cardboard)).width).toBeCloseTo(before.width, 4);
  expect(cardboard.errors).toEqual([]);
});
