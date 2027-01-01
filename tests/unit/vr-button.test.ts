import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { VrButton } from "../../src/vr-button.ts";

const tapped = vi.fn();
const opened = vi.fn();
let button: HTMLElement;

const send = (type: string, { cancelable = true, at = [10, 10] } = {}) => {
  const event = new Event(type, { bubbles: true, cancelable });
  Object.assign(event, { changedTouches: [{ clientX: at[0], clientY: at[1] }] });
  button.dispatchEvent(event);
  return event;
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  document.body.innerHTML = '<div class="player"><div class="vjs-vr-selector"><button></button></div></div>';
  button = document.querySelector("button") as HTMLElement;
  button.getBoundingClientRect = () => new DOMRect(0, 0, 20, 45);
  button.addEventListener("click", opened);
  new VrButton(document.querySelector(".player") as Element, tapped);
});
afterEach(() => vi.useRealTimers());

it("acts as the finger is lifted, without waiting for a click that may never come", () => {
  send("touchstart");
  vi.advanceTimersByTime(450);
  const end = send("touchend");
  expect(tapped).toHaveBeenCalledOnce();
  // So that no click follows to do it again
  expect(end.defaultPrevented).toBe(true);
  vi.advanceTimersByTime(2000);
  expect(opened).not.toHaveBeenCalled();
});

it("still takes a click by itself, such as from a mouse", () => {
  button.click();
  expect(tapped).toHaveBeenCalledOnce();
});

it("opens the menu when it's held, and does nothing more once it's let go", () => {
  send("touchstart");
  vi.advanceTimersByTime(700);
  expect(opened).toHaveBeenCalledOnce();
  expect(send("touchend").defaultPrevented).toBe(true);
  expect(tapped).not.toHaveBeenCalled();
});

it("doesn't act on a finger that slid away, or that was scrolling", () => {
  send("touchstart");
  send("touchend", { at: [10, 150] });
  send("touchstart");
  send("touchend", { cancelable: false });
  send("touchstart");
  send("touchcancel");
  vi.advanceTimersByTime(2000);
  expect(tapped).not.toHaveBeenCalled();
  expect(opened).not.toHaveBeenCalled();
});
