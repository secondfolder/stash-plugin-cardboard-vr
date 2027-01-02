export type Phone = "iphone" | "android";

/** Headsets whose browsers say they're Android too. They show VR by themselves, so they're left to it */
const HEADSETS = /OculusBrowser|Quest|Pico|Wolvic|Vive|\bVR\b/i;

/** The VR libraries know iPhones by the platform, and Android by the user agent. Android tablets don't say "Mobile" */
export function phoneFrom({ platform, userAgent }: Pick<Navigator, "platform" | "userAgent">): Phone | undefined {
  if (/iPhone|iPod/.test(platform)) return "iphone";
  return /Android/.test(userAgent) && /Mobile/.test(userAgent) && !HEADSETS.test(userAgent) ? "android" : undefined;
}

const POSE_KEY = "cardboard-vr-pose-as-phone";

function wantsToPose(): boolean {
  try {
    return sessionStorage.getItem(POSE_KEY) !== null;
  } catch {
    return false;
  }
}

/** Loads the page again with this computer taken for a phone, to try changes out on. For this tab only */
export function poseAsPhone(): void {
  sessionStorage.setItem(POSE_KEY, "1");
  location.reload();
}

/** The VR libraries only make a Cardboard display if the browser says it's a phone. They ask as each player's made */
function pose(): void {
  const userAgent = `${navigator.userAgent} (Android; Mobile)`;
  Object.defineProperty(navigator, "userAgent", { get: () => userAgent, configurable: true });
  // Computers have none, or say they aren't turned, which the display takes to mean an upright phone
  const orientation = () => (window.innerWidth > window.innerHeight ? 90 : 0);
  Object.defineProperty(window, "orientation", { get: orientation, configurable: true });
}

const real = phoneFrom(navigator);
/** Whether it's really a computer */
export const posing = !real && wantsToPose();
if (posing) pose();

export const phone: Phone | undefined = posing ? "android" : real;
