import { afterEach, beforeEach, expect, it, vi } from "vitest";

const stub = (requestPermission: unknown, secure = true) => {
  vi.stubGlobal("isSecureContext", secure);
  vi.stubGlobal("DeviceMotionEvent", { requestPermission });
};
/** A new page, which has asked for nothing yet */
const load = async () => (await import("../../src/motion-permission.ts")).askForMotion;

beforeEach(() => vi.resetModules());
afterEach(() => vi.unstubAllGlobals());

it("asks once, however many taps there are, and not again once it's been given", async () => {
  const request = vi.fn().mockResolvedValue("granted");
  stub(request);
  const ask = await load();
  expect(await Promise.all([ask(), ask()])).toEqual(["granted", "granted"]);
  expect(await ask()).toBe("granted");
  expect(request).toHaveBeenCalledOnce();
});

it("asks again after being refused, or after the browser didn't count it as a tap", async () => {
  const request = vi.fn().mockRejectedValueOnce(new Error("no tap")).mockResolvedValueOnce("denied");
  request.mockResolvedValue("granted");
  stub(request);
  const ask = await load();
  expect(await ask()).toBe("refused");
  expect(await ask()).toBe("refused");
  expect(await ask()).toBe("granted");
});

it("says when the page isn't secure, instead of asking", async () => {
  const request = vi.fn();
  stub(request, false);
  expect(await (await load())()).toBe("needs-https");
  expect(request).not.toHaveBeenCalled();
});

it("says what to do about it when there's no motion", async () => {
  const messages = async (userAgent: string) => {
    vi.resetModules();
    vi.stubGlobal("navigator", { platform: "", userAgent });
    return import("../../src/motion-permission.ts");
  };
  const iphone = await messages("iPhone");
  expect(iphone.motionMessage("refused")).toContain("close Stash completely and reopen it");
  expect(iphone.motionMessage("needs-https")).toContain("https://");
  expect(iphone.motionMessage("granted")).toBeUndefined();
  expect(iphone.motionMessage("not-asked-for")).toBeUndefined();
  // Android never asks, so there's nothing to be asked again
  const android = await messages("Android Mobile");
  expect(android.motionMessage("refused")).toBe(android.NO_MOTION);
});
