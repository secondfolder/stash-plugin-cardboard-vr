import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MouseHead } from "../../src/mouse-head.ts";
import { forward } from "../../src/quaternion.ts";

let canvas: HTMLCanvasElement;
let mouse: MouseHead;
let stop: () => void;
const reached = vi.fn();

function send(type: string, movementX = 0, movementY = 0): void {
  const event = new MouseEvent(type, { bubbles: true, button: 0 });
  Object.defineProperties(event, { movementX: { value: movementX }, movementY: { value: movementY } });
  canvas.dispatchEvent(event);
}

beforeEach(() => {
  canvas = document.body.appendChild(document.createElement("canvas"));
  reached.mockClear();
  for (const type of ["mousedown", "mouseup", "click"]) canvas.addEventListener(type, () => reached(type));
  mouse = new MouseHead();
  stop = mouse.start();
});
afterEach(() => {
  stop();
  canvas.remove();
});

it("looks the other way from where the picture's dragged, without that being a click", () => {
  send("mousedown");
  send("mousemove", 200, 100);
  send("mouseup");
  send("click");
  const [x, y] = forward(mouse.head);
  expect(x).toBeLessThan(-0.3);
  expect(y).toBeGreaterThan(0.1);
  expect(reached).not.toHaveBeenCalled();
});

it("only looks around while it's pressed, and lets clicks through but not the rest", () => {
  send("mousemove", 200, 100);
  send("mousedown");
  send("mouseup");
  send("click");
  expect(mouse.head).toEqual([0, 0, 0, 1]);
  expect(reached.mock.calls).toEqual([["click"]]);
});
