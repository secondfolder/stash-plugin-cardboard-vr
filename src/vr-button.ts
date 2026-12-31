const LONG_PRESS_MS = 500;
const BUTTON = ".vjs-vr-selector > button";

/** Whether there's a real headset, which the player can use by itself. iPhones can't have one so far */
async function hasHeadset(): Promise<boolean> {
  const { xr } = navigator as { xr?: { isSessionSupported(mode: string): Promise<boolean> } };
  return !!(await xr?.isSessionSupported("immersive-vr").catch(() => false));
}

/**
 * Makes Stash's VR button do something else when it's tapped, instead of opening its menu. Pressing and holding it opens
 * the menu.
 *
 * video.js acts on the touches themselves, so that no click follows. So this keeps them all from it.
 */
export class VrButton {
  private headset = false;
  private lettingThrough = false;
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

  /** Shows that it's been tapped, when there's something to wait for */
  set busy(busy: boolean) {
    this.button?.classList.toggle("cardboard-vr-busy", busy);
  }

  private menuIsOpen(): boolean {
    return !!this.player.querySelector(".vjs-vr-selector .vjs-menu.vjs-lock-showing");
  }

  private readonly handle = (event: Event): void => {
    const onButton = event.target instanceof Element && event.target.closest(BUTTON);
    // With the menu open, a tap closes it as usual
    if (!onButton || this.headset || this.lettingThrough || (this.menuIsOpen() && !this.held)) return;
    event.stopPropagation();
    if (event.type === "touchstart") {
      this.held = false;
      this.timer = setTimeout(() => {
        this.held = true;
        this.openMenu();
      }, LONG_PRESS_MS);
    } else if (event.type === "touchend" || event.type === "touchcancel") {
      clearTimeout(this.timer);
      // Otherwise a click follows
      if (this.held) event.preventDefault();
      this.held = false;
    } else if (event.type === "click") {
      this.tapped();
    }
  };
}
