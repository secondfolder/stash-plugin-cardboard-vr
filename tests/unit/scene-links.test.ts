import { expect, it, vi } from "vitest";
import { goToScene, linkShownHere, showScenesHere, shownHere } from "../../src/scene-links.ts";

it("has our own page show a scene while it's open, and Stash otherwise", () => {
  const push = vi.spyOn(history, "pushState").mockImplementation(() => undefined);
  const show = vi.fn();
  const stop = showScenesHere(show);
  shownHere("/scenes/1");
  expect(linkShownHere()).toBe("/scenes/1");
  goToScene("2", ["1", "2"]);
  expect(show).toHaveBeenCalledWith("/scenes/2?qs=1&qs=2");
  expect(push).not.toHaveBeenCalled();

  stop();
  expect(linkShownHere()).toBeUndefined();
  goToScene("2", ["1", "2"]);
  expect(show).toHaveBeenCalledTimes(1);
  expect(String(push.mock.calls[0]?.[2])).toMatch(/\/scenes\/2\?qs=1&qs=2$/);
});
