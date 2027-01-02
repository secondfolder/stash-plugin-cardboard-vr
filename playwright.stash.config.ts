import { defineConfig } from "@playwright/test";
import { IPHONE, onAndroid } from "./playwright.config.ts";
import type { StashOptions } from "./tests/stash/fixtures.ts";

const IMAGES = {
  "v0.31.1": "v0.31.1",
  "v0.32.0": "v0.32.0",
  develop: "development@sha256:4a95e1721522798769ff9b881eb2eb4059e07fc19699dc8319b24adfd0255bb3",
};

/** The built plugin in a real Stash, in Docker: each supported version */
export default defineConfig<object, StashOptions>({
  testDir: "./tests/stash",
  forbidOnly: !!process.env.CI,
  // Each has a Stash of its own, and does one file's tests in one browser
  workers: 4,
  // Only for what never finishes. How long the tests take depends on how busy the computer is, which mustn't fail them
  timeout: 300_000,
  expect: { timeout: 60_000 },
  reporter: [["list"]],
  use: {
    browserName: "webkit",
    userAgent: IPHONE,
    viewport: { width: 852, height: 393 },
    // iPhones give its size upright, however they're held
    screen: { width: 393, height: 852 },
    deviceScaleFactor: 3,
    screenshot: "only-on-failure",
    // What the page said and asked for, which is often what tells why
    trace: { mode: "retain-on-failure", screenshots: false, snapshots: false, sources: false },
  },
  projects: Object.entries(IMAGES).flatMap(([name, tag]) => {
    const image = `stashapp/stash:${tag}`;
    return [
      { name, use: { image } },
      { name: `android-${name}`, use: { image, ...onAndroid } },
    ];
  }),
});
