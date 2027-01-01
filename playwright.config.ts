import { defineConfig } from "@playwright/test";
import type { Libraries } from "./tests/render/fixtures.ts";

/** The VR library goes by this as well as by the platform */
export const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1";

/** Safari's engine, posing as an iPhone, with the libraries each supported Stash ships */
export default defineConfig<object, { libraries: Libraries }>({
  testDir: "./tests/render",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  workers: 2,
  // Only for what never finishes. How long the tests take depends on how busy the computer is, which mustn't fail them
  timeout: 300_000,
  expect: { timeout: 60_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : [["list"]],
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
    { name: "stash-v0.31.1", use: { libraries: { videoJs: "video.js-7", videoJsVr: "videojs-vr-1" } } },
    { name: "stash-v0.32.0", use: { libraries: { videoJs: "video.js-7", videoJsVr: "videojs-vr-3" } } },
    { name: "stash-develop", use: { libraries: { videoJs: "video.js-8", videoJsVr: "videojs-vr-3" } } },
  ],
});
