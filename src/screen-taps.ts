/** A finger that stays longer is holding the phone, and one that moves further is swiping, in ms and pixels */
const LONGEST_MS = 700;
const FURTHEST = 24;
/** The display's gear, in the middle of the picture's bottom edge, and its back arrow, at the top left. In pixels */
const BUTTON = 42;

/** Where in Cardboard mode's picture something is, in pixels from its top left, and how big the picture is */
export type InPicture = { x: number; y: number; width: number; height: number };

const isButton = ({ x, y, width, height }: InPicture) =>
  (Math.abs(x - width / 2) < BUTTON && y > height - BUTTON) || (x < BUTTON && y < BUTTON);

/**
 * Notices taps on Cardboard mode's picture, and passes on those that are for the display's own buttons.
 *
 * It goes by the touches, as the VR library stops the clicks that would follow them, or pauses the video. The display goes
 * by clicks, and by where on the page they are as if the picture wasn't turned. So it gets clicks made for it.
 */
export class ScreenTaps {
  private finger?: { id: number; x: number; y: number; at: number };

  constructor(
    private readonly inPicture: (canvas: HTMLCanvasElement, x: number, y: number) => InPicture,
    private readonly tapped: (at: InPicture) => void,
  ) {}

  /** @returns What stops it */
  start(): () => void {
    const options = { capture: true, passive: false };
    const types = { touchstart: this.touched, touchend: this.lifted, touchcancel: this.forget, click: this.clicked };
    for (const [type, listener] of Object.entries(types)) {
      window.addEventListener(type, listener as EventListener, options);
    }
    return () => {
      this.finger = undefined;
      for (const [type, listener] of Object.entries(types)) {
        window.removeEventListener(type, listener as EventListener, options);
      }
    };
  }

  private readonly touched = ({ target, touches, timeStamp }: TouchEvent): void => {
    const [touch] = touches;
    const alone = touch && touches.length === 1 && target instanceof HTMLCanvasElement;
    this.finger = alone ? { id: touch.identifier, x: touch.clientX, y: touch.clientY, at: timeStamp } : undefined;
  };

  private readonly forget = (): void => {
    this.finger = undefined;
  };

  private readonly lifted = (event: TouchEvent): void => {
    const { finger } = this;
    this.finger = undefined;
    const [touch] = event.changedTouches;
    if (!finger || touch?.identifier !== finger.id || !(event.target instanceof HTMLCanvasElement)) return;
    const moved = Math.hypot(touch.clientX - finger.x, touch.clientY - finger.y);
    if (moved > FURTHEST || event.timeStamp - finger.at > LONGEST_MS) return;
    // Or a click may follow
    if (event.cancelable) event.preventDefault();
    this.tap(event.target, touch.clientX, touch.clientY);
  };

  private readonly clicked = (event: MouseEvent): void => {
    if (!(event.target instanceof HTMLCanvasElement) || !event.isTrusted) return;
    event.stopImmediatePropagation();
    this.tap(event.target, event.clientX, event.clientY);
  };

  private tap(canvas: HTMLCanvasElement, clientX: number, clientY: number): void {
    const at = this.inPicture(canvas, clientX, clientY);
    if (!isButton(at)) return this.tapped(at);
    canvas.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y }));
  }
}
