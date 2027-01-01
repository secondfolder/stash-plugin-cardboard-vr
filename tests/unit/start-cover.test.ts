import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { coverUntilTapped } from "../../src/start-cover.ts";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});
const startButton = () => document.querySelector<HTMLButtonElement>(".cardboard-vr-start-button");

it("can only be tapped once there's a video, and then starts it", () => {
  const session = { canStart: vi.fn(() => false), enterFromTap: vi.fn(async () => undefined) };
  let found: typeof session | undefined;
  coverUntilTapped(() => found);
  expect(startButton()?.getAttribute("aria-disabled")).toBe("true");
  found = session;
  vi.advanceTimersByTime(200);
  expect(startButton()?.getAttribute("aria-disabled")).toBe("true");
  session.canStart.mockReturnValue(true);
  vi.advanceTimersByTime(200);
  expect(startButton()?.getAttribute("aria-disabled")).toBe("false");
  expect(startButton()?.textContent).toContain("Tap to start");
  startButton()?.click();
  expect(session.enterFromTap).toHaveBeenCalledTimes(1);
  expect(startButton()).toBeNull();
});

it("goes away by itself with the page", () => {
  const remove = coverUntilTapped(() => undefined);
  expect(startButton()).not.toBeNull();
  remove();
  expect(startButton()).toBeNull();
  expect(vi.getTimerCount()).toBe(0);
});

it("still counts a tap from when the player had lost its video for a moment", () => {
  const session = { canStart: vi.fn(() => true), enterFromTap: vi.fn(async () => undefined) };
  coverUntilTapped(() => session);
  session.canStart.mockReturnValue(false);
  startButton()?.click();
  expect(session.enterFromTap).not.toHaveBeenCalled();
  session.canStart.mockReturnValue(true);
  vi.advanceTimersByTime(100);
  expect(session.enterFromTap).toHaveBeenCalledTimes(1);
  expect(startButton()).toBeNull();
});

it("doesn't start by itself long after a tap, as the browser wouldn't allow it", () => {
  const session = { canStart: vi.fn(() => true), enterFromTap: vi.fn(async () => undefined) };
  coverUntilTapped(() => session);
  session.canStart.mockReturnValue(false);
  startButton()?.click();
  vi.advanceTimersByTime(3000);
  session.canStart.mockReturnValue(true);
  vi.advanceTimersByTime(100);
  expect(session.enterFromTap).not.toHaveBeenCalled();
  expect(startButton()?.getAttribute("aria-disabled")).toBe("false");
});

it("leaves its words alone while nothing changes, as Safari doesn't count a tap if they're replaced during it", () => {
  coverUntilTapped(() => ({ canStart: () => true, enterFromTap: async () => undefined }));
  const words = startButton()?.querySelector("strong")?.firstChild;
  expect(words?.textContent).toBe("Tap to start");
  vi.advanceTimersByTime(500);
  expect(startButton()?.querySelector("strong")?.firstChild).toBe(words);
});
