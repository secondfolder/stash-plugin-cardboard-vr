import { expect, it } from "vitest";
import { isOnlyHere } from "../../src/qr-code.ts";

it.each([
  ["localhost", true],
  ["127.0.0.1", true],
  ["[::1]", true],
  ["stash.localhost", true],
  ["192.168.1.20", false],
  ["stash.local", false],
  ["localhost.example.com", false],
])("knows whether %s leads anywhere from a phone", (hostname, onlyHere) => {
  expect(isOnlyHere(hostname)).toBe(onlyHere);
});
