import { afterEach, expect, it, vi } from "vitest";
import { serverSpeed } from "../../src/server-speed.ts";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("keeps what the server managed for an hour", () => {
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
  });
  vi.useFakeTimers({ now: 1_800_000_000_000 });
  expect(serverSpeed.managed).toBeUndefined();
  serverSpeed.remember(0.98765);
  vi.advanceTimersByTime(59 * 60_000);
  expect(serverSpeed.managed).toBe(0.988);
  vi.advanceTimersByTime(60_000);
  expect(serverSpeed.managed).toBeUndefined();
});
