import { PLUGIN_ID } from "./settings.ts";

/** What a tap on the cover starts */
export type Startable = { canStart(): boolean; enterFromTap(): Promise<void> };

const LOOK_EVERY_MS = 50;
/** How long after a tap the browser still takes what's done to be because of it. iPhones are the strictest */
const TAP_COUNTS_FOR_MS = 1000;

/** Opened from the Home Screen, rather than in the browser */
const isApp = () =>
  (navigator as { standalone?: boolean }).standalone === true || matchMedia("(display-mode: standalone)").matches;

function make<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ""): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

/**
 * Covers the page until it's tapped, and then goes into Cardboard mode. Browsers only give a page the phone's motion, and
 * let it play sound, from a tap. That has to be once there's a player for it to start.
 *
 * @returns What takes it away
 */
export function coverUntilTapped(session: () => Startable | undefined): () => void {
  const cover = make("div", "cardboard-vr-start");
  const start = make("button", "cardboard-vr-start-button");
  start.type = "button";
  start.setAttribute("aria-disabled", "true");
  const words = make("strong", "", "Loading...");
  start.append(words, make("span", "", "Then put your phone in the headset"));
  const others = make("div", "cardboard-vr-start-others");
  const uncover = make("button", "", "Show the page");
  uncover.type = "button";
  others.append(uncover);
  if (!isApp()) {
    const install = make("a", "", "Add to Home Screen");
    install.href = new URL(`plugin/${PLUGIN_ID}/assets/install.html`, document.baseURI).href;
    others.append(install);
  }
  cover.append(start, others);

  const ready = () => {
    const found = session();
    return found?.canStart() ? found : undefined;
  };
  let tappedAt = -Infinity;
  const look = () => {
    const found = ready();
    if (found && performance.now() - tappedAt < TAP_COUNTS_FOR_MS) {
      remove();
      void found.enterFromTap();
      return;
    }
    const now = found ? "Tap to start" : "Loading...";
    // Writing the same words again would be new ones, and the browser doesn't count a tap if what's under it changes
    if (words.textContent === now) return;
    words.textContent = now;
    // Not really disabled, or a tap just as that changes would be lost
    start.setAttribute("aria-disabled", String(!found));
  };
  const timer = setInterval(look, LOOK_EVERY_MS);
  const remove = () => {
    clearInterval(timer);
    cover.remove();
  };
  start.addEventListener("click", () => {
    // The player loses its video for a moment as Stash sets it up. Then it starts once that's back
    tappedAt = performance.now();
    look();
  });
  uncover.addEventListener("click", remove);
  look();
  document.body.append(cover);
  return remove;
}
