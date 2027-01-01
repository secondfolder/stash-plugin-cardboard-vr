import { phone } from "./platform.ts";

export type MotionAccess = "granted" | "refused" | "needs-https" | "not-asked-for";

type AskingMotionEvent = { requestPermission?: () => Promise<PermissionState> };

let asking: Promise<MotionAccess> | undefined;

/**
 * Asks for the phone's motion, which iPhones only allow from a tap. Once it's been given, or while it's being asked for,
 * doesn't ask again.
 */
export function askForMotion(): Promise<MotionAccess> {
  asking ??= ask().then((access) => {
    if (access !== "granted") asking = undefined;
    return access;
  });
  return asking;
}

async function ask(): Promise<MotionAccess> {
  if (!window.isSecureContext) return "needs-https";
  const { DeviceMotionEvent: motion } = window as { DeviceMotionEvent?: AskingMotionEvent };
  // Before iOS 13, and in most browsers on Android, pages just get it
  if (!motion?.requestPermission) return "not-asked-for";
  try {
    return (await motion.requestPermission()) === "granted" ? "granted" : "refused";
  } catch {
    return "refused";
  }
}

export const NO_MOTION =
  "The video won't follow your head, as the browser isn't sharing the phone's motion. Allow motion sensors in its settings for this site.";

export function motionMessage(access: MotionAccess): string | undefined {
  if (access === "refused") {
    // Only iPhones ask again
    if (phone === "android") return NO_MOTION;
    return "The video won't follow your head without motion access. To be asked again, close Stash completely and reopen it.";
  }
  if (access === "needs-https") {
    return "The video won't follow your head, as phones only share motion with secure pages. Open Stash at an https:// address.";
  }
  return undefined;
}
