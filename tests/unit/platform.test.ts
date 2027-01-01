import { expect, it } from "vitest";
import { phoneFrom } from "../../src/platform.ts";

const android = (details: string, mobile = " Mobile") =>
  `Mozilla/5.0 (Linux; Android ${details}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/161.0.0.0${mobile} Safari/537.36`;

it.each([
  ["an iPhone", "iPhone", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X)", "iphone"],
  ["Chrome on Android", "Linux armv81", android("10; K"), "android"],
  ["Firefox on Android", "Linux aarch64", "Mozilla/5.0 (Android 16; Mobile; rv:145.0) Gecko/145.0", "android"],
  ["an Android tablet", "Linux armv81", android("10; K", ""), undefined],
  ["a Quest", "Linux armv81", `${android("14; Quest 3", " OculusBrowser/40.0 Mobile VR")}`, undefined],
  ["a Mac", "MacIntel", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", undefined],
  ["Linux", "Linux x86_64", "Mozilla/5.0 (X11; Linux x86_64) Chrome/161.0.0.0 Safari/537.36", undefined],
])("knows %s", (_, platform, userAgent, phone) => {
  expect(phoneFrom({ platform, userAgent })).toBe(phone);
});
