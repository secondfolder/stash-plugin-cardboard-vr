import { doNothing } from "./do-nothing.ts";
import { phone } from "./platform.ts";
import type { Player } from "./vr-internals.ts";

/** Adds `viewport-fit=cover` to a viewport tag's content, so the page reaches the screen's edges behind the notch */
export function withViewportCover(content: string): string {
  const others = content.split(",").map((part) => part.trim());
  return [...others.filter((part) => part && !part.startsWith("viewport-fit")), "viewport-fit=cover"].join(", ");
}

const viewportTag = () => document.querySelector<HTMLMetaElement>('meta[name="viewport"]');

/** Makes the page ready for Cardboard mode. Returns what puts it back exactly as it was */
export function coverScreen(): () => void {
  const tag = viewportTag();
  if (!tag) return doNothing;
  const before = tag.content;
  tag.content = withViewportCover(before);
  // Chrome on Android otherwise zooms out to fit anything that's wider than the screen, and the picture with it
  if (phone === "android") tag.content += ", minimum-scale=1";
  return () => {
    tag.content = before;
  };
}

/** For a computer, where nothing else leaves unless it's fullscreen. video.js would only stop filling the window */
export function leaveOnEscape(leave: () => void): () => void {
  const pressed = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.stopImmediatePropagation();
    leave();
  };
  window.addEventListener("keydown", pressed, { capture: true });
  return () => window.removeEventListener("keydown", pressed, { capture: true });
}

let blackFor = 0;
let putColourBack = doNothing;
/**
 * Has what's around the page be black, such as an iPhone's status bar, rather than the colour of Stash's pages. Several
 * things can want it at a time. Returns what puts the colour back, once none of them do
 */
export function blackAround(): () => void {
  if (blackFor++ === 0) {
    const root = document.documentElement;
    const tags = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')];
    const before = tags.map(({ content }) => content);
    root.classList.add("cardboard-vr-black");
    for (const tag of tags) tag.content = "#000000";
    putColourBack = () => {
      root.classList.remove("cardboard-vr-black");
      for (const [i, tag] of tags.entries()) tag.content = before[i] ?? "";
    };
  }
  let done = false;
  return () => {
    if (done) return;
    done = true;
    if (--blackFor === 0) putColourBack();
  };
}

/** Lets the stylesheet know that Cardboard mode is on */
export function showOnlyVideo(): () => void {
  const root = document.documentElement;
  const putBack = blackAround();
  root.classList.add("cardboard-vr-on");
  return () => {
    root.classList.remove("cardboard-vr-on");
    putBack();
  };
}

/** Only what's in the element that's fullscreen shows, if there is one */
export const topOfPage = (): Element => document.fullscreenElement ?? document.body;

const MESSAGE_MS = 8000;
export function showMessage(text: string): void {
  document.querySelector(".cardboard-vr-message")?.remove();
  const message = document.createElement("div");
  message.className = "cardboard-vr-message";
  message.setAttribute("role", "status");
  message.textContent = text;
  topOfPage().append(message);
  setTimeout(() => message.remove(), MESSAGE_MS);
}

/**
 * Entering Cardboard mode makes the player fill the window twice over. The second time, video.js takes "no scrolling" to
 * be the page's normal state, and goes back to that on leaving, so the page can't scroll any more. So only do it once.
 */
export function fillWindowOnce(player: Player): void {
  const enterFullWindow = player.enterFullWindow;
  if (!enterFullWindow) return;
  player.enterFullWindow = function () {
    if (!this.isFullWindow) enterFullWindow.call(this);
  };
}

/** For a player that was disposed while filling the window: it never gave the page its scrolling back */
export function releaseWindow(player: Player): void {
  if (!player.isFullWindow) return;
  player.isFullWindow = false;
  document.documentElement.style.overflow = player.docOrigOverflow ?? "";
  document.body.classList.remove("vjs-full-window");
}

/**
 * Asks for the screen to stay on, and lets go again. iPhones only allow it from a tap, and after one they always do until
 * the page is loaded again. So asking in time for a tap to count lets Cardboard mode have it later.
 *
 * @returns False if it takes a tap
 */
export async function mayKeepScreenOn(): Promise<boolean> {
  const { wakeLock } = navigator as { wakeLock?: WakeLock };
  try {
    await (await wakeLock?.request("screen"))?.release();
    return true;
  } catch (error) {
    return (error as Error).name !== "NotAllowedError";
  }
}

/** How often to look whether the screen's still being kept on */
const KEPT_ON_EVERY_MS = 5000;

/**
 * Keeps the screen on, whether or not the video's playing, until the function it returns is called. The display tries to
 * by playing a hidden video, which iPhones refuse.
 *
 * The browser lets go whenever the page is hidden, and can at other times. It can also refuse until there's been a tap,
 * such as after the page has been loaded again. So it keeps asking.
 */
export function keepScreenOn(): () => void {
  // Not there before iOS 16.4, nor on pages without HTTPS
  const { wakeLock } = navigator as { wakeLock?: WakeLock };
  if (!wakeLock) return doNothing;
  let held: WakeLockSentinel | undefined;
  let asking = false;
  let done = false;
  const ask = async () => {
    if (asking || (held && !held.released) || document.visibilityState !== "visible") return;
    asking = true;
    try {
      const lock = await wakeLock.request("screen");
      if (done) void lock.release();
      else held = lock;
    } catch {
      // Refused, such as in Low Power Mode. The screen then turns off as it usually would
    }
    asking = false;
  };
  void ask();
  const timer = setInterval(ask, KEPT_ON_EVERY_MS);
  document.addEventListener("visibilitychange", ask);
  // Before anything that stops it
  window.addEventListener("touchend", ask, { capture: true });
  return () => {
    done = true;
    clearInterval(timer);
    document.removeEventListener("visibilitychange", ask);
    window.removeEventListener("touchend", ask, { capture: true });
    void held?.release();
  };
}
