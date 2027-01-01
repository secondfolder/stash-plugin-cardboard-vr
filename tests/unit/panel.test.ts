import { beforeEach, describe, expect, it, vi } from "vitest";
import { Panel } from "../../src/panel.ts";
import { aboutX, aboutY, DEGREES, multiply } from "../../src/quaternion.ts";
import type { ThreeParts } from "../../src/three-parts.ts";
import type { Vr } from "../../src/vr-internals.ts";

let points: number[];
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ scale: vi.fn() } as never);
});

function panel(): Panel {
  const makeMesh = (positions: number[]) => {
    points = positions;
    const set = vi.fn();
    return { position: { set }, scale: { set }, quaternion: { set } };
  };
  const hung = new Panel({ makeMesh } as unknown as ThreeParts, {} as Vr, 1000, 500, 80, 10);
  hung.place([0, 0, 0, 1]);
  return hung;
}

describe("a panel around the viewer", () => {
  it("is as near at its sides as in its middle", () => {
    panel();
    // The viewer's a metre in front of its middle
    for (let i = 0; i < points.length; i += 3) {
      expect(Math.hypot(points[i] ?? 0, (points[i + 2] ?? 0) - 1)).toBeCloseTo(1);
    }
    expect(Math.atan2(points.at(-3) ?? 0, 1 - (points.at(-1) ?? 0)) / DEGREES).toBeCloseTo(40);
  });

  it("knows where on it is being looked at", () => {
    const hung = panel();
    expect(hung.lookedAt([0, 0, 0, 1])).toEqual({ x: 500, y: 250 });
    expect(hung.lookedAt(aboutY(-40 * DEGREES))?.x).toBeCloseTo(1000);
    expect(hung.lookedAt(aboutY(20 * DEGREES))?.x).toBeCloseTo(250);
    const up = hung.lookedAt(multiply(aboutY(-40 * DEGREES), aboutX(10 * DEGREES)));
    expect(up?.x).toBeCloseTo(1000);
    expect(up?.y).toBeCloseTo(250 - Math.tan(10 * DEGREES) * (1000 / (80 * DEGREES)));
    expect(hung.lookedAt(aboutY(Math.PI))).toBeUndefined();
  });
});
