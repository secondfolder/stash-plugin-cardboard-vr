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
  if (!tag) return () => {};
  const before = tag.content;
  tag.content = withViewportCover(before);
  return () => {
    tag.content = before;
  };
}

/** Lets the stylesheet know that Cardboard mode is on, and holds the hint it shows while the phone is upright */
export function showOnlyVideo(): () => void {
  const root = document.documentElement;
  const hint = document.createElement("div");
  hint.className = "cardboard-vr-turn";
  hint.textContent = "Turn your phone sideways";
  document.body.append(hint);
  root.classList.add("cardboard-vr-on");
  return () => {
    root.classList.remove("cardboard-vr-on");
    hint.remove();
  };
}

const MESSAGE_MS = 8000;
export function showMessage(text: string): void {
  document.querySelector(".cardboard-vr-message")?.remove();
  const message = document.createElement("div");
  message.className = "cardboard-vr-message";
  message.setAttribute("role", "status");
  message.textContent = text;
  document.body.append(message);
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
 * Keeps the screen on, until the function it returns is called. The display tries to by playing a hidden video, which
 * iPhones refuse. The browser lets go whenever the page is hidden, so ask again when it's back.
 */
export function keepScreenOn(): () => void {
  // Not there before iOS 16.4, nor on pages without HTTPS
  const { wakeLock } = navigator as { wakeLock?: WakeLock };
  if (!wakeLock) return () => {};
  let held: WakeLockSentinel | undefined;
  let done = false;
  const ask = async () => {
    if (document.visibilityState !== "visible") return;
    try {
      const lock = await wakeLock.request("screen");
      if (done) void lock.release();
      else held = lock;
    } catch {
      // Refused, such as in Low Power Mode. The screen then turns off as it usually would
    }
  };
  void ask();
  document.addEventListener("visibilitychange", ask);
  return () => {
    done = true;
    document.removeEventListener("visibilitychange", ask);
    void held?.release();
  };
}
