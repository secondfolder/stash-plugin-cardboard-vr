import { topOfPage } from "./page-chrome.ts";
import { oneEye, phone } from "./platform.ts";
import { aboutZ, DEGREES, multiply, type Quaternion } from "./quaternion.ts";
import type { InPicture } from "./screen-taps.ts";
import { storage } from "./storage.ts";

/** Which way a phone on its side is turned, as `window.orientation` has it: 90 with the home button's end to the right */
export type Way = 90 | -90;

/** Gravity has to pull sideways by this much to tell which way is up, in m/s². Little enough to tell lying down */
const SOME = 3;
const SOME_FOR_MS = 300;
/** Once it's known it takes more to change it, as looking behind you overhead is upside down too */
const MOST = 7.5;
const MOST_FOR_MS = 1000;
const WAY_KEY = "cardboard-vr-way";

/** A computer's window can be any shape, and isn't turned */
const isUpright = () => !oneEye && window.innerHeight > window.innerWidth;

/** Works out which way the phone has been turned from which way is down */
export class HeldWay {
  private known = false;
  private since?: { way: Way; at: number };

  constructor(public way: Way) {}

  /**
   * @param x, y Gravity along the phone's short and long sides, as iPhones give it: towards the ground
   * @returns Whether that settled which way it is
   */
  add(x: number, y: number, now: number): boolean {
    const way = x < 0 ? 90 : -90;
    if (
      Math.abs(x) < (this.known ? MOST : SOME) ||
      Math.abs(x) < 1.5 * Math.abs(y) ||
      (this.known && way === this.way)
    ) {
      this.since = undefined;
      return false;
    }
    if (this.since?.way !== way) this.since = { way, at: now };
    if (now - this.since.at < (this.known ? MOST_FOR_MS : SOME_FOR_MS)) return false;
    this.since = undefined;
    this.way = way;
    this.known = true;
    return true;
  }
}

/**
 * How long the picture is, and where its middle is down the page, to be exactly as long as the screen. The lenses only
 * line up if it is.
 *
 * In an app on the Home Screen, the page starts either at the top of the screen, and the status bar is then an inset, or
 * below the status bar.
 */
export function pictureOn(page: { height: number; insetTop: number }, screenLength: number, inApp: boolean) {
  const length = inApp ? Math.max(screenLength, page.height) : page.height;
  const top = page.insetTop > 0 ? 0 : page.height - length;
  return { length, middle: top + length / 2 };
}

function insetTop(): number {
  const probe = document.createElement("div");
  probe.style.cssText = "position: fixed; visibility: hidden; padding-top: env(safe-area-inset-top, 0px)";
  document.body.append(probe);
  const inset = Number.parseFloat(getComputedStyle(probe).paddingTop) || 0;
  probe.remove();
  return inset;
}

const isApp = () =>
  (navigator as { standalone?: boolean }).standalone === true || matchMedia("(display-mode: standalone)").matches;

/**
 * Turns Cardboard mode's picture on its side while the page is upright, so the phone's rotation can stay locked. If it
 * isn't, the page turns upright when the phone points straight up, and the picture then stays as it was.
 *
 * Only the picture's turned, as everything there is to see in Cardboard mode is drawn in it.
 */
export class TurnedPicture {
  private held: HeldWay;
  private back?: HTMLElement;
  private again?: ReturnType<typeof setTimeout>;
  private readonly root = document.documentElement;

  /**
   * @param settled Called once it's known which way the phone's being held
   * @param exit What the back arrow does. The display's own is under the status bar
   */
  constructor(
    private readonly settled: () => void,
    private readonly exit: () => void,
  ) {
    this.held = new HeldWay(90);
  }

  start(): void {
    const turned = window.orientation;
    this.held = new HeldWay(turned === -90 || (turned !== 90 && storage.get(WAY_KEY) === "-90") ? -90 : 90);
    const back = document.createElement("button");
    back.type = "button";
    back.className = "cardboard-vr-back";
    back.setAttribute("aria-label", "Leave Cardboard mode");
    back.addEventListener("click", this.exit);
    this.back = back;
    window.addEventListener("resize", this.layOut);
    window.addEventListener("devicemotion", this.moved);
    this.layOut();
    // The inset only comes once the page has taken in that it's to reach the screen's edges
    this.again = setTimeout(this.layOut, 300);
  }

  stop(): void {
    clearTimeout(this.again);
    window.removeEventListener("resize", this.layOut);
    window.removeEventListener("devicemotion", this.moved);
    this.back?.remove();
    this.back = undefined;
    this.root.classList.remove("cardboard-vr-upright");
    for (const name of ["length", "middle", "turn"]) this.root.style.removeProperty(`--cardboard-vr-${name}`);
    if (!this.root.getAttribute("style")) this.root.removeAttribute("style");
  }

  /** Where the head is, given where the phone is. The display takes an upright page to mean an upright phone */
  head(held: Quaternion): Quaternion {
    return isUpright() ? multiply(held, aboutZ(-this.held.way * DEGREES)) : held;
  }

  private readonly layOut = (): void => {
    const { root } = this;
    root.classList.toggle("cardboard-vr-upright", isUpright());
    // Turned the other way, or in Safari itself, the display's own arrow isn't under the status bar
    if (this.back && this.back.parentElement !== topOfPage()) topOfPage().append(this.back);
    if (this.back) this.back.hidden = !(isUpright() && isApp() && this.held.way === 90);
    const { length, middle } = pictureOn(
      { height: window.innerHeight, insetTop: insetTop() },
      Math.max(screen.width, screen.height),
      isApp(),
    );
    root.style.setProperty("--cardboard-vr-length", `${length}px`);
    root.style.setProperty("--cardboard-vr-middle", `${middle}px`);
    // With the home button's end to the right, the phone's right side is up
    root.style.setProperty("--cardboard-vr-turn", `${this.held.way}deg`);
  };

  private readonly moved = ({ accelerationIncludingGravity: gravity, timeStamp }: DeviceMotionEvent): void => {
    // Android has it the other way round, as the standard does: away from the ground
    const sign = phone === "android" ? -1 : 1;
    if (!gravity || !this.held.add(sign * (gravity.x ?? 0), sign * (gravity.y ?? 0), timeStamp)) return;
    storage.set(WAY_KEY, String(this.held.way));
    this.layOut();
    this.settled();
  };

  /** Where in the picture somewhere on the page is */
  inPicture(canvas: HTMLCanvasElement, clientX: number, clientY: number): InPicture {
    const { left, right, top, bottom, width, height } = canvas.getBoundingClientRect();
    if (!isUpright()) return { x: clientX - left, y: clientY - top, width, height };
    const [x, y] = this.held.way === 90 ? [clientY - top, right - clientX] : [bottom - clientY, clientX - left];
    return { x, y, width: height, height: width };
  }
}
