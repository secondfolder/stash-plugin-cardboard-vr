import { phone } from "./platform.ts";

const LONG_PRESS_MS = 600;
/** How far outside the button a finger can be lifted, in pixels, as fingers roll */
const NEAR = 24;
const BUTTON = ".vjs-vr-selector > button";

/**
 * Whether there's a real headset, which the player can use by itself. iPhones can't have one so far. Android phones say
 * they have, but it's the phone itself in a Cardboard headset
 */
async function hasHeadset(): Promise<boolean> {
  if (phone === "android") return false;
  const { xr } = navigator as { xr?: { isSessionSupported(mode: string): Promise<boolean> } };
  return !!(await xr?.isSessionSupported("immersive-vr").catch(() => false));
}

/** Whether a finger was lifted on the button, rather than having slid off it to change its mind */
function isOver(button: Element, event: Event): boolean {
  const touch = (event as Partial<TouchEvent>).changedTouches?.[0];
  if (!touch) return true;
  const { left, right, top, bottom } = button.getBoundingClientRect();
  const { clientX: x, clientY: y } = touch;
  return x > left - NEAR && x < right + NEAR && y > top - NEAR && y < bottom + NEAR;
}

/**
 * Makes Stash's VR button do something else when it's tapped, instead of opening its menu. Pressing and holding it opens
 * the menu.
 *
 * video.js acts on the touches themselves, so that no click follows. So this keeps them all from it. It acts as the finger
 * is lifted too: iPhones send the click up to 0.7 s later, and by then they're asking for motion access over the page.
 */
export class VrButton {
  private headset = false;
  private lettingThrough = false;
  private touching = false;
  private held = false;
  private timer?: ReturnType<typeof setTimeout>;

  constructor(
    private readonly player: Element,
    private readonly tapped: () => void,
  ) {
    void hasHeadset().then((has) => {
      this.headset = has;
      // The library's Cardboard button would be a second one
      player.classList.toggle("cardboard-vr-one-button", !has);
    });
    for (const type of ["touchstart", "touchend", "touchcancel", "mouseenter", "click"]) {
      player.addEventListener(type, this.handle, { capture: true });
    }
  }

  private get button(): HTMLElement | null {
    return this.player.querySelector<HTMLElement>(BUTTON);
  }

  openMenu(): void {
    if (this.menuIsOpen()) return;
    this.lettingThrough = true;
    this.button?.click();
    this.lettingThrough = false;
  }

  private menuIsOpen(): boolean {
    return !!this.player.querySelector(".vjs-vr-selector .vjs-menu.vjs-lock-showing");
  }

  private hold(): void {
    // If the page was busy, the finger may have been lifted in time without the page having heard of it yet
    this.timer = setTimeout(() => {
      if (!this.touching) return;
      this.held = true;
      this.openMenu();
    }, 50);
  }

  private readonly handle = (event: Event): void => {
    const onButton = event.target instanceof Element && event.target.closest(BUTTON);
    // With the menu open, a tap closes it as usual
    if (!onButton || this.headset || this.lettingThrough || (this.menuIsOpen() && !this.held)) return;
    event.stopPropagation();
    if (event.type === "touchstart") {
      this.touching = true;
      this.held = false;
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.hold(), LONG_PRESS_MS);
    } else if (event.type === "touchend" || event.type === "touchcancel") {
      const tapped =
        this.touching && !this.held && event.type === "touchend" && event.cancelable && isOver(onButton, event);
      clearTimeout(this.timer);
      this.touching = false;
      this.held = false;
      // Otherwise a click follows
      if (event.cancelable) event.preventDefault();
      if (tapped) this.tapped();
    } else if (event.type === "click") {
      this.tapped();
    }
  };
}
