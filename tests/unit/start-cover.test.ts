import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { coverPage } from "../../src/start-cover.ts";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});
const startButton = () => document.querySelector<HTMLButtonElement>(".cardboard-vr-start-button");
const words = () => startButton()?.querySelector("strong")?.textContent;
const canTap = () => startButton()?.getAttribute("aria-disabled") === "false";

const makeSession = (canStart = true) => ({
  canStart: vi.fn(() => canStart),
  startFromTap: vi.fn(async () => undefined),
  isInCardboardMode: vi.fn(() => false),
  pause: vi.fn(),
});

it("can only be tapped once there's a video, and then starts it", async () => {
  const session = makeSession(false);
  let found: typeof session | undefined;
  coverPage(() => found);
  expect(canTap()).toBe(false);
  found = session;
  vi.advanceTimersByTime(200);
  expect([words(), canTap()]).toEqual(["Loading...", false]);
  session.canStart.mockReturnValue(true);
  vi.advanceTimersByTime(200);
  expect([words(), canTap()]).toEqual(["Tap to start", true]);
  startButton()?.click();
  expect([words(), canTap()]).toEqual(["Starting...", false]);
  startButton()?.click();
  await vi.advanceTimersByTimeAsync(200);
  expect(session.startFromTap).toHaveBeenCalledTimes(1);
});

it("is there again after Cardboard mode, with the video paused", async () => {
  const session = makeSession();
  coverPage(() => session);
  startButton()?.click();
  session.isInCardboardMode.mockReturnValue(true);
  await vi.advanceTimersByTimeAsync(5000);
  expect(session.pause).not.toHaveBeenCalled();
  session.isInCardboardMode.mockReturnValue(false);
  await vi.advanceTimersByTimeAsync(100);
  expect(session.pause).toHaveBeenCalledTimes(1);
  expect([words(), canTap()]).toEqual(["Tap to continue", true]);
  startButton()?.click();
  expect(session.startFromTap).toHaveBeenCalledTimes(2);
});

it("can be tapped again if it didn't start", async () => {
  const session = makeSession();
  let fail = () => {};
  session.startFromTap.mockImplementation(
    () =>
      new Promise((_, reject) => {
        fail = () => reject(new Error("It didn't"));
      }),
  );
  coverPage(() => session);
  startButton()?.click();
  await vi.advanceTimersByTimeAsync(6000);
  expect(words()).toBe("Starting...");
  fail();
  await vi.advanceTimersByTimeAsync(2000);
  expect([words(), canTap()]).toEqual(["Tap to start", true]);
});

it("waits for a video that's to go on by itself, but not for ever", () => {
  coverPage(() => makeSession(), true);
  expect([words(), canTap()]).toEqual(["Starting...", false]);
  vi.advanceTimersByTime(11_000);
  expect([words(), canTap()]).toEqual(["Tap to start", true]);
});

it("goes away by itself with the page", () => {
  const remove = coverPage(() => undefined);
  expect(startButton()).not.toBeNull();
  remove();
  expect(startButton()).toBeNull();
  expect(vi.getTimerCount()).toBe(0);
});

it("stays away once the page has been asked for", () => {
  const session = makeSession();
  coverPage(() => session);
  const [uncover] = document.querySelectorAll<HTMLButtonElement>(".cardboard-vr-start-others button");
  uncover?.click();
  session.isInCardboardMode.mockReturnValue(true);
  vi.advanceTimersByTime(100);
  session.isInCardboardMode.mockReturnValue(false);
  vi.advanceTimersByTime(100);
  expect(startButton()).toBeNull();
  expect(session.pause).not.toHaveBeenCalled();
});

it("still counts a tap from when the player had lost its video for a moment", () => {
  const session = makeSession();
  coverPage(() => session);
  session.canStart.mockReturnValue(false);
  startButton()?.click();
  expect(session.startFromTap).not.toHaveBeenCalled();
  session.canStart.mockReturnValue(true);
  vi.advanceTimersByTime(100);
  expect(session.startFromTap).toHaveBeenCalledTimes(1);
});

it("doesn't start by itself long after a tap, as the browser wouldn't allow it", () => {
  const session = makeSession();
  coverPage(() => session);
  session.canStart.mockReturnValue(false);
  startButton()?.click();
  vi.advanceTimersByTime(3000);
  session.canStart.mockReturnValue(true);
  vi.advanceTimersByTime(100);
  expect(session.startFromTap).not.toHaveBeenCalled();
  expect(canTap()).toBe(true);
});

it("leaves its words alone while nothing changes, as Safari doesn't count a tap if they're replaced during it", () => {
  const session = makeSession();
  coverPage(() => session);
  const before = startButton()?.querySelector("strong")?.firstChild;
  expect(before?.textContent).toBe("Tap to start");
  vi.advanceTimersByTime(500);
  expect(startButton()?.querySelector("strong")?.firstChild).toBe(before);
});
