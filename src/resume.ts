import type { ClipList } from "./clips.ts";
import { readScreening, type Screening } from "./vr-kind.ts";
import type { Player } from "./vr-internals.ts";

/** What was being watched when the page was reloaded, to go on with it */
export type Resume = {
  scene: string;
  time: number;
  paused: boolean;
  muted: boolean;
  /** Set if it was in Cardboard mode. "unknown" is a type from another version of this, to be worked out again */
  as?: Screening | "unknown";
  /** The link to it, if that was in our own page and so isn't the page's address */
  link?: string;
  /** The markers that were being played, if they were */
  clips?: ClipList;
};

/** What to tell the viewer that a tap would get them, out of what the browser only allows from one */
export function tapMessage({ still, silenced, sleeps }: Record<"still" | "silenced" | "sleeps", boolean>) {
  const gets = [still && "head tracking", silenced && "sound"].filter(Boolean).join(" and ");
  if (gets) return `Tap the screen for ${gets}`;
  return sleeps ? "Tap the screen to keep it on" : undefined;
}

const KEY = "cardboard-vr-resume";
/** Any later, and it's not from a reload that's just been */
const WITHIN_MS = 60_000;

/** For this tab only, and only until it's been used */
export function leaveToResume(resume: Resume): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ ...resume, at: Date.now() }));
  } catch {
    // Then it starts from the beginning
  }
}

function left(): Resume | undefined {
  try {
    const { at, as, ...resume } = JSON.parse(sessionStorage.getItem(KEY) ?? "{}");
    // Nor if there's no time there at all
    if (!(Date.now() - at < WITHIN_MS)) return undefined;
    return as === undefined ? resume : { ...resume, as: readScreening(as) ?? "unknown" };
  } catch {
    return undefined;
  }
}

export function takeResume(): Resume | undefined {
  const resume = left();
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Then there was nothing there
  }
  return resume;
}

/** What's there for the player to go on with, which is left for it to take. Our own page has to show the link */
export const toBeResumed = left;

/** Any further from where it should be, in seconds, and it isn't there */
const NEAR_S = 5;
/** It's there to stay once it's been there for this long */
const STAYED_MS = 1000;
const GIVE_UP_MS = 10_000;
const LOOK_EVERY_MS = 100;

/**
 * Sees that a video that's just been put somewhere stays there. Stash also goes to where it last saved, and that can be
 * later. And a browser can forget where a video's been put if nothing of it has loaded, and then play it from the start.
 *
 * @param wanted Whether it's still the same video
 */
export async function stayAt(
  player: Pick<Player, "currentTime" | "seeking" | "readyState">,
  time: number,
  wanted: () => boolean,
): Promise<void> {
  const started = Date.now();
  let thereSince: number | undefined;
  while (wanted() && Date.now() - started < GIVE_UP_MS) {
    const isNear = Math.abs(player.currentTime() - time) <= NEAR_S;
    // Before then, it only says where it's been told to go
    const isSettled = !player.seeking() && player.readyState() >= 2;
    if (!isNear || !isSettled) thereSince = undefined;
    else if (thereSince === undefined) thereSince = Date.now();
    // Any longer, and it would undo what the viewer does
    else if (Date.now() - thereSince >= STAYED_MS) return;
    if (!isNear && !player.seeking()) player.currentTime(time);
    await new Promise((resolve) => setTimeout(resolve, LOOK_EVERY_MS));
  }
}
