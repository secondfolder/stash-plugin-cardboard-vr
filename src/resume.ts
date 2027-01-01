import type { Screening } from "./vr-kind.ts";

/** What was being watched when the page was reloaded, to go on with it */
export type Resume = {
  scene: string;
  time: number;
  paused: boolean;
  muted: boolean;
  /** Set if it was in Cardboard mode */
  as?: Screening;
};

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

export function takeResume(): Resume | undefined {
  try {
    const { at, ...resume } = JSON.parse(sessionStorage.getItem(KEY) ?? "{}");
    sessionStorage.removeItem(KEY);
    return Date.now() - at < WITHIN_MS ? resume : undefined;
  } catch {
    return undefined;
  }
}
