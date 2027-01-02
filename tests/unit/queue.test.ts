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
const numbers = (queue: Queue, from: number, to: number, now: number) =>
  queue.between(from, to, now).map(({ number }) => number);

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

it("knows whether it goes on, if only once Stash has loaded more", () => {
  const goesOn = () => {
    const queue = new Queue();
    return { earlier: queue.goesOn(-1, 0), later: queue.goesOn(1, 0), exists: queue.exists(0) };
  };
  expect(goesOn()).toEqual({ earlier: false, later: false, exists: false });
  list(1, 3, 1);
  expect(goesOn()).toEqual({ earlier: false, later: true, exists: true });
  list(1, 3, 2);
  expect(goesOn()).toEqual({ earlier: true, later: true, exists: true });
  list(1, 3, 3);
  expect(goesOn()).toEqual({ earlier: true, later: false, exists: true });
  list(1, 3, 3, { more: () => {} });
  expect(goesOn()).toEqual({ earlier: true, later: true, exists: true });
  list(5, 1, 5);
  expect(goesOn()).toEqual({ earlier: true, later: false, exists: true });
});

it("knows where it is, and has those that are asked for", () => {
  list(1, 12, 6);
  const queue = new Queue();
  expect(queue.known(0)).toEqual({ first: 1, last: 12, current: 6 });
  expect(queue.between(6, 6, 0)).toEqual([
    { number: 6, title: "Video 6", picture: "/scene/6/screenshot", current: true },
  ]);
  expect(numbers(queue, 10, 20, 0)).toEqual([10, 11, 12]);
});

it("has Stash load the rest as it gets to them, and waits for that", () => {
  const less = vi.fn();
  list(41, 40, 41, { less });
  const queue = new Queue();
  expect(numbers(queue, 41, 43, 0)).toEqual([41, 42, 43]);
  expect(less).not.toHaveBeenCalled();
  for (const now of [0, 16, 32]) expect(numbers(queue, 39, 43, now)).toEqual([41, 42, 43]);
  expect(less).toHaveBeenCalledOnce();
  list(1, 80, 41);
  expect(numbers(queue, 39, 43, 1000)).toEqual([39, 40, 41, 42, 43]);

  const more = vi.fn();
  list(1, 40, 39, { more });
  queue.between(38, 44, 9000);
  expect(more).toHaveBeenCalledOnce();
});

it("goes to one by way of Stash's own link", () => {
  list(1, 3, 1);
  const clicked = vi.fn((event: Event) => event.preventDefault());
  document.querySelectorAll("a")[2]?.addEventListener("click", clicked);
  const queue = new Queue();
  queue.known(0);
  queue.play(3);
  expect(clicked).toHaveBeenCalledOnce();
});
