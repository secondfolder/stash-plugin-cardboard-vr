import { afterEach, expect, it, vi } from "vitest";
import { Queue } from "../../src/queue.ts";

/** Stash's list, with so many in it from so far into the queue, and what its buttons for more do */
function list(
  start: number,
  count: number,
  current: number,
  { less = () => {}, more = undefined as undefined | (() => void) } = {},
) {
  const items = Array.from({ length: count }, (_, i) => start + i);
  document.body.innerHTML = `<div id="queue-content">
    ${start > 1 ? "<div><button id='less'></button></div>" : ""}
    <ol start="${start}">${items
      .map(
        (n) => `<li class="${n === current ? "current" : ""}"><a href="#${n}">
          <img src="/scene/${n}/screenshot"><span class="queue-scene-title"> Video ${n} </span></a></li>`,
      )
      .join("")}</ol>
    ${more ? "<div><button id='more'></button></div>" : ""}
  </div>`;
  document.getElementById("less")?.addEventListener("click", less);
  if (more) document.getElementById("more")?.addEventListener("click", more);
}
const numbers = (queue: Queue, now: number) => queue.shown(now).items.map(({ number }) => number);

afterEach(() => {
  document.body.innerHTML = "";
});

it("isn't there without others to go to", () => {
  expect(new Queue().exists(0)).toBe(false);
  list(1, 1, 1);
  expect(new Queue().exists(0)).toBe(false);
  list(1, 2, 1);
  expect(new Queue().exists(0)).toBe(true);
});

it("opens around the one that's playing, and goes through the rest", () => {
  list(1, 12, 6);
  const queue = new Queue();
  queue.open(0);
  expect(queue.shown(0)).toMatchObject({ earlier: true, later: true });
  expect(queue.shown(0).items[2]).toEqual({
    number: 6,
    title: "Video 6",
    picture: "/scene/6/screenshot",
    current: true,
  });
  queue.turn(1);
  expect(numbers(queue, 0)).toEqual([9, 10, 11, 12]);
  expect(queue.shown(0).later).toBe(false);
  queue.turn(-1);
  queue.turn(-1);
  expect(numbers(queue, 0)).toEqual([1, 2, 3, 4, 5]);
  expect(queue.shown(0).earlier).toBe(false);
});

it("is full at the end of the queue", () => {
  list(1, 12, 12);
  const queue = new Queue();
  queue.open(0);
  expect(numbers(queue, 0)).toEqual([8, 9, 10, 11, 12]);
});

it("has Stash load the rest as it gets to them", () => {
  const less = vi.fn(() => list(1, 80, 41));
  list(41, 40, 41, { less });
  const queue = new Queue();
  queue.open(0);
  expect(less).toHaveBeenCalledOnce();
  expect(numbers(queue, 1000)).toEqual([39, 40, 41, 42, 43]);

  const more = vi.fn();
  list(1, 40, 39, { more });
  queue.open(2000);
  expect(more).toHaveBeenCalledOnce();
  expect(queue.shown(2000).later).toBe(true);
});

it("goes to one by way of Stash's own link", () => {
  list(1, 3, 1);
  const clicked = vi.fn((event: Event) => event.preventDefault());
  document.querySelectorAll("a")[2]?.addEventListener("click", clicked);
  const queue = new Queue();
  queue.open(0);
  queue.play(3);
  expect(clicked).toHaveBeenCalledOnce();
});
