import { expect, it, vi } from "vitest";
import { needsTap, play } from "../../src/play.ts";

const refuse = (name: string) => async () => {
  throw Object.assign(new Error("No"), { name });
};

it("says when the browser won't play without a tap, until it does", async () => {
  const player = { paused: vi.fn(() => true), play: vi.fn(refuse("NotAllowedError")) };
  play(player);
  await vi.waitFor(() => expect(needsTap(player)).toBe(true));
  player.paused.mockReturnValue(false);
  expect(needsTap(player)).toBe(false);
  player.play.mockImplementation(async () => undefined as never);
  play(player);
  player.paused.mockReturnValue(true);
  await vi.waitFor(() => expect(needsTap(player)).toBe(false));
});

it("leaves out other reasons, such as being paused before it started", async () => {
  const player = { paused: () => true, play: refuse("AbortError") };
  play(player);
  await Promise.resolve();
  expect(needsTap(player)).toBe(false);
});
