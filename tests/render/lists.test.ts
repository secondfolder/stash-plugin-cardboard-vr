import { PNG } from "pngjs";
import { type CardboardPage, expect, test } from "./fixtures.ts";

/** Stash's list of what's in the queue, whose links say which was clicked */
async function addQueue({ page }: CardboardPage, count: number): Promise<void> {
  await page.evaluate((count) => {
    const list = document.createElement("div");
    list.id = "queue-content";
    list.style.display = "none";
    const items = Array.from({ length: count }, (_, i) => {
      const link = `<a href="#${i + 1}"><span class="queue-scene-title">Video ${i + 1}</span></a>`;
      return `<li class="${i ? "" : "current"}">${link}</li>`;
    });
    list.innerHTML = `<ol start="1">${items.join("")}</ol>`;
    document.body.append(list);
  }, count);
}

test("scrolls the queue by looking below its middle, which the view follows only so far", { tag: "@once" }, async ({
  cardboard,
}) => {
  await cardboard.open();
  await addQueue(cardboard, 200);
  await cardboard.chooseAndEnter("360");
  await cardboard.wearHeadset();
  await cardboard.tap(0.3, 0.3);
  await cardboard.tapTile("left", "main", "More");
  // Its middle is where the menu's was, and not where this is
  await cardboard.stareAt("more", "Queue", { hasQueue: true });
  await cardboard.picture("queue");
  await cardboard.moveHead({ to: [0, 17], ms: 400 }, { to: [0, 17], ms: 300 });
  expect((await cardboard.cameraFacing()).up).toBe(17);
  // The middle stays still, to choose from
  await cardboard.moveHead({ to: [0, -17], ms: 600 }, { to: [0, -17], ms: 300 });
  expect((await cardboard.cameraFacing()).up).toBe(-17);

  await cardboard.moveHead({ to: [0, -38], ms: 600 }, { to: [0, -38], ms: 3000 });
  const { up } = await cardboard.cameraFacing();
  expect(up).toBeLessThan(-20);
  expect(up).toBeGreaterThan(-24);
  await cardboard.picture("scrolling");

  await cardboard.moveHead({ to: [0, 0], ms: 500 }, { to: [0, 0], ms: 400 });
  expect((await cardboard.cameraFacing()).up).toBe(0);
  await cardboard.picture("after");
  await cardboard.keepStill(1500);
  const numberChosen = () => cardboard.page.evaluate(() => Number(location.hash.slice(1)));
  // That's their names, which can be read for as long as it takes
  expect(await numberChosen()).toBe(0);
  const button = -21;
  await cardboard.moveHead({ to: [button, 0], ms: 300 }, { to: [button, 0], ms: 1300 });
  // It may have stopped with the gap between two of them in the middle
  if (!(await numberChosen())) await cardboard.moveHead({ to: [button, 3], ms: 200 }, { to: [button, 3], ms: 1300 });
  const chosen = await numberChosen();
  expect(chosen).toBeGreaterThan(5);
  expect(chosen).toBeLessThan(30);
  expect(cardboard.errors).toEqual([]);
});

test("browses videos, and chooses one by staring at its play button", { tag: "@once" }, async ({ cardboard }) => {
  await cardboard.open();
  const { page } = cardboard;
  await page.route("**/graphql", (route) => {
    const { query, variables } = route.request().postDataJSON();
    if (query.includes("findTags")) {
      return route.fulfill({ json: { data: { findTags: { tags: [{ id: "9", name: "VR" }] } } } });
    }
    if (query.includes("findSavedFilters")) {
      const names = [
        "Beach",
        "Mountains, but only the longer ones that haven't been watched yet",
        "Newest from the sea",
      ];
      const findSavedFilters = names.map((name, i) => ({ id: `${i}`, name, find_filter: {}, object_filter: {} }));
      return route.fulfill({ json: { data: { findSavedFilters } } });
    }
    if (!query.includes("findScenes(")) {
      return route.fulfill({ json: { data: { configuration: { ui: { vrTag: "VR" }, plugins: {} } } } });
    }
    const first = (variables.filter.page - 1) * 40 + 1;
    const scenes = Array.from({ length: 40 }, (_, i) => ({
      id: `${first + i}`,
      title: `Video ${first + i}${i % 3 ? "" : ", with a name that is too long to fit below its picture"}`,
      files: [{ basename: "", duration: 60 * (first + i) }],
      paths: { screenshot: `/covers/${first + i}` },
      tags: [{ id: "9" }],
    }));
    return route.fulfill({ json: { data: { findScenes: { count: 1000, scenes } } } });
  });
  // The second has a picture for each eye, and the others are all one
  await page.route("**/covers/*", (route) => {
    const both = route.request().url().endsWith("/2");
    const image = new PNG({ width: 600, height: both ? 300 : 338 });
    for (let i = 0; i < image.width * image.height; i++) {
      const [x, y] = [i % image.width, Math.floor(i / image.width)];
      const part = both ? (x % 300) / 300 : x / 600;
      // Nothing like its top in its bottom half, or it could be one that has an eye's picture in each of those
      const shade = 255 * (y < image.height / 2 ? part : 1 - part);
      image.data.set([shade, shade, both && x >= 300 ? 255 : 0, 255], i * 4);
    }
    return route.fulfill({ contentType: "image/png", body: PNG.sync.write(image) });
  });
  await cardboard.chooseAndEnter("360");
  await cardboard.wearHeadset();
  await cardboard.tap(0.3, 0.3);
  await cardboard.tapTile("left", "main", "More");
  await cardboard.untilAnswered("findScenes(", () => cardboard.tapTile("left", "more", "Browse"));
  await cardboard.wait(1000);
  await cardboard.picture("browse");

  await cardboard.untilAnswered("findSavedFilters", () => cardboard.tapTile("left", "browse", "Saved filters"));
  await cardboard.wait(300);
  await cardboard.picture("saved");
  const filters = ["Beach", "Mountains", "Newest"].map((name, i) => ({ id: `${i}`, name }));
  await cardboard.untilAnswered("findScenes(", () =>
    cardboard.stareAt("saved", "Beach", { saved: { filters, offset: 0 } }, 1300),
  );
  await cardboard.wait(1000);
  await cardboard.picture("filtered");

  const items = [1, 2, 3, 4].map((id) => ({ id: `${id}`, title: `Video ${id}`, vr: true }));
  const browse = { items, from: 0, offset: 0 };
  await cardboard.stareAt("browse", "Video 2", { browse }, 700);
  expect(new URL(page.url()).pathname).toBe("/");
  await cardboard.picture("staring");
  await cardboard.keepStill(600);
  expect(new URL(page.url()).pathname).toBe("/scenes/2");
  expect(cardboard.errors).toEqual([]);
});
