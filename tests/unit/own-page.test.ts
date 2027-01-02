import { beforeEach, expect, it, vi } from "vitest";

const platform = vi.hoisted(() => ({ phone: "iphone" }));
vi.mock("../../src/platform.ts", () => ({
  get phone() {
    return platform.phone;
  },
}));
const { needsOwnPage, useOwnManifest } = await import("../../src/own-page.ts");

const link = () => document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
let failed: string | null;
beforeEach(() => {
  platform.phone = "iphone";
  failed = null;
  vi.stubGlobal("sessionStorage", { getItem: () => failed });
  document.head.innerHTML = '<link rel="manifest" href="/manifest.json">';
});

it("only opens the page again on an iPhone, and not if it's been done or didn't work", () => {
  expect(needsOwnPage()).toBe(true);
  platform.phone = "android";
  expect(needsOwnPage()).toBe(false);
  platform.phone = "iphone";
  failed = "1";
  expect(needsOwnPage()).toBe(false);
  failed = null;
  useOwnManifest();
  expect(needsOwnPage()).toBe(false);
});

it("has the plugin's own manifest until it's put back", () => {
  const before = link()?.href;
  const putBack = useOwnManifest();
  expect(link()?.href).toMatch(/\/plugin\/cardboard-vr\/assets\/app\.json$/);
  putBack();
  expect(link()?.href).toBe(before);
  document.head.innerHTML = "";
  expect(() => useOwnManifest()()).not.toThrow();
});
