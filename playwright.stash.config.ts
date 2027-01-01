import { defineConfig } from "@playwright/test";
import { IPHONE } from "./playwright.config.ts";
import type { StashOptions } from "./tests/stash/fixtures.ts";

/** The built plugin in a real Stash, in Docker: each supported version */
export default defineConfig<object, StashOptions>({
  testDir: "./tests/stash",
  forbidOnly: !!process.env.CI,
  workers: 1,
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
  },
  projects: [
    { name: "v0.31.1", use: { image: "stashapp/stash:v0.31.1" } },
    { name: "v0.32.0", use: { image: "stashapp/stash:v0.32.0" } },
    {
      name: "develop",
      use: {
        image: "stashapp/stash:development@sha256:4a95e1721522798769ff9b881eb2eb4059e07fc19699dc8319b24adfd0255bb3",
      },
    },
  ],
});
