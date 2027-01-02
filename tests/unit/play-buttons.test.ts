import { describe, expect, it } from "vitest";
import { spreadFrom } from "../../src/play-buttons.ts";
import { aboutX, aboutY, angleApart, DEGREES, forward, levelOf, multiply, type Vector } from "../../src/quaternion.ts";

describe("spreadFrom", () => {
  const head = (left: number, up: number) => multiply(aboutY(left * DEGREES), aboutX(up * DEGREES));
  const looks = [head(0, 0), head(70, -40), head(-160, 60), head(10, 90)];

  it("has one near wherever the viewer looks, and no two near each other", () => {
    for (const from of looks) {
      const places = spreadFrom(from).map(forward);
      for (const [i, place] of places.entries()) {
        for (const other of places.slice(i + 1)) expect(angleApart(place, other) / DEGREES).toBeGreaterThan(63);
      }
      for (let up = -90; up <= 90; up += 5) {
        for (let left = -180; left < 180; left += 5) {
          const at: Vector = forward(head(left, up));
          const nearest = Math.min(...places.map((place) => angleApart(place, at)));
          expect(nearest / DEGREES).toBeLessThan(38);
        }
      }
    }
  });

  it("leaves what's being looked at clear, with one just below it, and has them upright", () => {
    const places = spreadFrom(head(30, 10));
    const offs = places.map((place) => angleApart(forward(place), forward(head(30, 10))) / DEGREES);
    expect(Math.min(...offs)).toBeCloseTo(20);
    for (const place of places) expect(levelOf(place).lean).toBeCloseTo(0);
  });
});
