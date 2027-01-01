import { defineConfig } from "@playwright/test";
import type { Libraries } from "./tests/render/fixtures.ts";

/** The VR library goes by this as well as by the platform */
export const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1";

/** Chrome says it's this model whatever the phone is */
const ANDROID =
  "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/161.0.0.0 Mobile Safari/537.36";
/** The size is an iPhone's too, as the tests look for things in certain places */
export const onAndroid = {
  browserName: "chromium",
  userAgent: ANDROID,
  isMobile: true,
  // There's no graphics card to draw with, and every pixel is drawn
  deviceScaleFactor: 1.5,
  hasTouch: true,
} as const;

const VERSIONS = {
  "stash-v0.31.1": { videoJs: "video.js-7", videoJsVr: "videojs-vr-1" },
  "stash-v0.32.0": { videoJs: "video.js-7", videoJsVr: "videojs-vr-3" },
  "stash-develop": { videoJs: "video.js-8", videoJsVr: "videojs-vr-3" },
};

/**
 * Tests tagged with this are of the plugin's own controls, which are the same whichever libraries there are. So they're run
 * with only one version's, in each browser. What's drawn, and going in and out of Cardboard mode, are tested with them all
 */
const ONCE = /@once/;
const ONCE_WITH = "stash-v0.32.0";

/** Safari's engine posing as an iPhone, and Chrome's as an Android phone, with the libraries each supported Stash ships */
export default defineConfig<object, { libraries: Libraries }>({
  testDir: "./tests/render",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // All there is to be had of CI's computers, but not of somebody's own
  workers: process.env.CI ? "100%" : 5,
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
  projects: Object.entries(VERSIONS).flatMap(([name, libraries]) => [
    { name, use: { libraries }, grepInvert: name === ONCE_WITH ? undefined : ONCE },
    {
      name: `android-${name}`,
      grepInvert: name === ONCE_WITH ? undefined : ONCE,
      use: { libraries, ...onAndroid },
      // Without the plugin it goes for WebXR, so there's nothing to see
      testIgnore: "**/still-needed.test.ts",
    },
  ]),
});
