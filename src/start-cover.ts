import { blackAround } from "./page-chrome.ts";
import { phone } from "./platform.ts";
import { PLUGIN_ID } from "./settings.ts";

/** What a tap on the cover starts */
export type Startable = {
  canStart(): boolean;
  /** Plays the video too, even if it's been paused */
  startFromTap(): Promise<void>;
  isInCardboardMode(): boolean;
  pause(): void;
};

const LOOK_EVERY_MS = 50;
/** How long after a tap the browser still takes what's done to be because of it. iPhones are the strictest */
const TAP_COUNTS_FOR_MS = 1000;
/** How long Cardboard mode can take to show, once it's been asked for */
const SHOWS_WITHIN_MS = 1500;
/** How long going on by itself after the page was reloaded can take. It has to load the video first */
const GOES_ON_WITHIN_MS = 10_000;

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
 * Covers the page whenever it isn't in Cardboard mode, and goes into that when it's tapped. Browsers only give a page the
 * phone's motion, and let it play sound, from a tap. That has to be once there's a player for it to start.
 *
 * It's there all along, and the stylesheet hides it in Cardboard mode like the rest of the page. So there's never a moment
 * between the two in which the page shows.
 *
 * @param goesOn Whether the video is about to go on by itself, as the page has been reloaded
 * @returns What takes it away
 */
export function coverPage(session: () => Startable | undefined, goesOn = false): () => void {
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
    const install = make("a", "cardboard-vr-install", "Add to Home Screen");
    install.href = new URL(`plugin/${PLUGIN_ID}/assets/install.html`, document.baseURI).href;
    // First, as it's easily missed, and adding this page from the Share menu looks as if it should do the same
    others.prepend(install);
    if (phone === "iphone") install.after(make("p", "", "Use this, not the Share menu here, which adds Stash itself"));
  }
  cover.append(start, others);

  const ready = () => {
    const found = session();
    return found?.canStart() ? found : undefined;
  };
  let tappedAt = -Infinity;
  let startingUntil = goesOn ? performance.now() + GOES_ON_WITHIN_MS : -Infinity;
  /** What's in Cardboard mode */
  let inside: Startable | undefined;
  let hasBeen = false;
  const begin = (found: Startable) => {
    tappedAt = -Infinity;
    // For as long as it takes
    startingUntil = Infinity;
    const finished = () => {
      if (startingUntil === Infinity) startingUntil = performance.now() + SHOWS_WITHIN_MS;
    };
    found.startFromTap().then(finished, finished);
  };
  const look = () => {
    const now = session();
    if (now?.isInCardboardMode()) {
      inside = now;
      hasBeen = true;
      startingUntil = -Infinity;
      return;
    }
    // It would be heard from behind the cover
    inside?.pause();
    inside = undefined;
    const found = ready();
    const isStarting = () => performance.now() < startingUntil;
    if (found && !isStarting() && performance.now() - tappedAt < TAP_COUNTS_FOR_MS) begin(found);
    const canTap = !!found && !isStarting();
    say(isStarting() ? "Starting..." : !found ? "Loading..." : hasBeen ? "Tap to continue" : "Tap to start", canTap);
  };
  const say = (now: string, canTap: boolean) => {
    // Writing the same words again would be new ones, and the browser doesn't count a tap if what's under it changes
    if (words.textContent === now) return;
    words.textContent = now;
    // Not really disabled, or a tap just as that changes would be lost
    start.setAttribute("aria-disabled", String(!canTap));
  };
  const timer = setInterval(look, LOOK_EVERY_MS);
  const putColourBack = blackAround();
  const remove = () => {
    clearInterval(timer);
    cover.remove();
    putColourBack();
  };
  start.addEventListener("click", () => {
    // The player loses its video for a moment as Stash sets it up. Then it starts once that's back
    if (performance.now() >= startingUntil) tappedAt = performance.now();
    look();
  });
  uncover.addEventListener("click", remove);
  look();
  document.body.append(cover);
  return remove;
}
