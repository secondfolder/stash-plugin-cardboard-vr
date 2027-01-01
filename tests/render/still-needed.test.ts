import { expect, test } from "./fixtures.ts";

/** If one of these fails, a library has fixed the bug itself, and our fix can go once no supported Stash needs it */

test("without the plugin, drawing is broken only on newer versions of three.js", async ({ cardboard, libraries }) => {
  await cardboard.open({ plugin: false });
  await cardboard.choose("180_LR");
  await cardboard.enter();
  if (libraries.videoJsVr === "videojs-vr-1") {
    await cardboard.expectBothEyes();
    return;
  }
  await cardboard.poll(() => cardboard.errors.join()).toContain("getInverse");
  expect(await cardboard.eyes()).not.toEqual({ left: "red", right: "blue" });
});

// biome-ignore lint/suspicious/useExpect: polling does
test("without the plugin, colours are too pale only on newer versions of three.js", async ({
  cardboard,
  libraries,
}) => {
  cardboard.source = "grey.webm";
  await cardboard.open({ plugin: false });
  await cardboard.choose("180_LR");
  const expected = libraries.videoJsVr === "videojs-vr-1" ? 64 : 137;
  await cardboard.poll(() => cardboard.brightness(0.25, 0.3)).toBeCloseTo(expected, -1);
});

test("without the plugin, the page can't scroll after leaving", async ({ cardboard, libraries }) => {
  // biome-ignore lint/suspicious/noSkippedTests: only where it isn't needed
  test.skip(libraries.videoJsVr === "videojs-vr-1", "Not needed: drawing works, so there's nothing to compare");
  await cardboard.open({ plugin: false });
  await cardboard.choose("180_LR");
  await cardboard.enter();
  await cardboard.pressBackArrow();
  expect(await cardboard.pageState()).toMatchObject({ overflow: "hidden", fullWindow: false });
});
