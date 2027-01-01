export type Phone = "iphone" | "android";

/** Headsets whose browsers say they're Android too. They show VR by themselves, so they're left to it */
const HEADSETS = /OculusBrowser|Quest|Pico|Wolvic|Vive|\bVR\b/i;

/** The VR libraries know iPhones by the platform, and Android by the user agent. Android tablets don't say "Mobile" */
export function phoneFrom({ platform, userAgent }: Pick<Navigator, "platform" | "userAgent">): Phone | undefined {
  if (/iPhone|iPod/.test(platform)) return "iphone";
  return /Android/.test(userAgent) && /Mobile/.test(userAgent) && !HEADSETS.test(userAgent) ? "android" : undefined;
}

export const phone = phoneFrom(navigator);
