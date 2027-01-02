import { beforeEach, describe, expect, it, vi } from "vitest";
import { Panel } from "../../src/panel.ts";
import { aboutX, aboutY, DEGREES, multiply } from "../../src/quaternion.ts";
import type { ThreeParts } from "../../src/three-parts.ts";
import type { Vr } from "../../src/vr-internals.ts";

let points: number[];
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ scale: vi.fn() } as never);
});

function panel(flat = false): Panel {
  const makeMesh = (positions: number[]) => {
    points = positions;
    const set = vi.fn();
    return { position: { set }, scale: { set }, quaternion: { set } };
  };
  const hung = new Panel({ makeMesh } as unknown as ThreeParts, {} as Vr, 1000, 500, 80, 10, 1, flat);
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

describe("a flat panel", () => {
  it("is all in one plane, so what's straight on it looks straight", () => {
    panel(true);
    expect(points.filter((_, i) => i % 3 === 2)).toEqual([0, 0, 0, 0]);
  });

  it("knows where on it is being looked at", () => {
    const hung = panel(true);
    const reach = 1000 / (80 * DEGREES);
    const aside = multiply(aboutY(-20 * DEGREES), aboutX(10 * DEGREES));
    const at = hung.lookedAt(aside);
    expect(at?.x).toBeCloseTo(500 + Math.tan(20 * DEGREES) * reach);
    expect(at?.y).toBeCloseTo(250 - (Math.tan(10 * DEGREES) / Math.cos(20 * DEGREES)) * reach);
    // What's level with each other on it is as far above its middle
    expect(Math.tan((hung.aboveMiddle(aside) ?? 0) * DEGREES) * reach).toBeCloseTo(250 - (at?.y ?? 0));
    expect(hung.distanceAt(aside)).toBeGreaterThan(hung.distanceAt([0, 0, 0, 1]));
  });
});

describe.each([false, true])("what one eye sees of it, if it's flat: %s", (flat) => {
  // Where the eye is, and where that spot on the panel is, from the middle of the head
  const spot = (x: number, y: number, distance: number, turned: number) => {
    const reach = 1000 / (80 * DEGREES);
    const [across, up] = [(x - 500) / reach, (250 - y) / reach];
    const angle = across - turned;
    if (!flat) return [Math.sin(angle) * distance, up * distance, -Math.cos(angle) * distance] as const;
    const [cos, sin] = [Math.cos(turned), Math.sin(turned)];
    return [(across * cos - sin) * distance, up * distance, (-cos - across * sin) * distance] as const;
  };
  it.each([0.15, 0.5, 1.5])("knows where that is at %f m away", (distance) => {
    const hung = panel(flat);
    hung.distance = distance;
    for (const turned of [0, 15 * DEGREES]) {
      for (const right of [-0.032, 0.032]) {
        for (const [x, y] of [
          [500, 250],
          [300, 400],
          [700, 100],
        ] as const) {
          const [px, py, pz] = spot(x, y, distance, turned);
          const aside = px - right;
          const toward = multiply(aboutY(-Math.atan2(aside, -pz)), aboutX(Math.atan2(py, Math.hypot(aside, pz))));
          // All as the head has it, which is turned to the right
          const head = aboutY(-turned);
          const at = hung.lookedAt(multiply(head, toward), { right, head });
          expect(at?.x).toBeCloseTo(x, 3);
          expect(at?.y).toBeCloseTo(y, 3);
        }
      }
    }
  });
});
