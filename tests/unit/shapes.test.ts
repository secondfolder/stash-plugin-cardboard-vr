import { describe, expect, it } from "vitest";
import { edgesOf, formOf, makeShape } from "../../src/shapes.ts";
import type { Vr } from "../../src/vr-internals.ts";
import type { Screening } from "../../src/vr-kind.ts";

const ACROSS = 33;

/** Which way a part of one eye's picture is, in degrees right and up, by where it is from -0.5 to 0.5 */
function directionOf(screening: Screening, aspect: number, across: number, up: number): number[] {
  const [x, y, z] = formOf(screening, aspect).place(across, up);
  return [Math.atan2(x, -z), Math.atan2(y, Math.hypot(x, z))].map((angle) => Math.round((angle * 180) / Math.PI));
}

describe("the shapes a video can be shown in", () => {
  it("goes halfway round, and as high as its shape makes it", () => {
    expect(directionOf("180 Mono", 1, 0, 0)).toEqual([0, 0]);
    expect(directionOf("180 Mono", 1, 0.5, 0)).toEqual([90, 0]);
    expect(directionOf("180 Mono", 1, 0, 0.5)[1]).toBe(90);
    expect(directionOf("180 Mono", 16 / 9, 0, 0.5)).toEqual([0, 51]);
    // Each eye's is squeezed, rather than cropped
    expect(directionOf("180 TB", 2, 0, 0.5)[1]).toBe(90);
    expect(edgesOf("180 Mono", 2, 1)).toEqual({ side: 90, top: 45 });
  });

  it("goes by how far from the middle it is, through a fisheye lens", () => {
    expect(directionOf("Fisheye190 Mono", 2, 0, 0)).toEqual([0, 0]);
    expect(directionOf("Fisheye190 Mono", 2, 0.25, 0)[0]).toBeCloseTo(47.5, -1);
    expect(directionOf("Fisheye190 Mono", 2, -0.5, 0)).toEqual([-95, 0]);
    expect(directionOf("Fisheye190 Mono", 2, 0, 0.5)[1]).toBeCloseTo(47.5, -1);
    expect(directionOf("Fisheye190 LR", 2, 0, 0.45)[1]).toBeCloseTo(85.5, -1);
  });

  it("goes as far round as each type does", () => {
    expect(directionOf("150 LR", 2, 0.5, 0)).toEqual([75, 0]);
    expect(directionOf("150 LR", 2, 0, 0.5)[1]).toBe(75);
    expect(directionOf("Fisheye200 Mono", 1, 0.5, 0)).toEqual([100, 0]);
    expect(directionOf("Fisheye220 LR", 2, -0.5, 0)).toEqual([-110, 0]);
    expect(edgesOf("Fisheye200 LR", 2, 1)).toEqual({ side: 100, top: 90 });
  });

  it("finds the part of the picture that's in a direction", () => {
    const all: Screening[] = [
      "180 Mono",
      "180 LR",
      "Fisheye190 Mono",
      "Fisheye190 TB",
      "360 LR",
      "Screen",
      "Screen LR",
    ];
    for (const screening of all) {
      const form = formOf(screening, 1.9, screening === "360 LR" || screening === "180 LR" ? 1.4 : 1);
      for (const [across, up] of [
        [0, 0],
        [0.3, 0.2],
        [-0.4, 0.1],
        [0.1, -0.35],
      ] as const) {
        const [x, y] = form.find(form.place(across, up));
        expect(
          [x, y].map((at) => at.toFixed(4)),
          screening,
        ).toEqual([across, up].map((at) => at.toFixed(4)));
      }
    }
  });

  it("has its edges further out when it's zoomed in", () => {
    const { side, top } = edgesOf("180 Mono", 2, 1.5);
    expect([Math.round(side), Math.round(top)]).toEqual([113, 64]);
  });

  it("unsqueezes 3D films that are only as wide as one picture", () => {
    expect(edgesOf("Screen LR", 32 / 9, 1)).toEqual(edgesOf("Screen", 16 / 9, 1));
    expect(edgesOf("Screen LR", 16 / 9, 1)).toEqual(edgesOf("Screen", 16 / 9, 1));
    expect(edgesOf("Screen TB", 8 / 9, 1)).toEqual(edgesOf("Screen", 16 / 9, 1));
  });
});

/** Enough of three.js's for a picture to be put on */
class FakeMesh {
  layer = 0;
  material = {};
  scale = { set: () => undefined };
  quaternion = { set: () => undefined };
  layers = {
    set: (layer: number) => {
      this.layer = layer;
    },
    enable: () => undefined,
  };
  constructor(readonly geometry = FakeMesh.grid()) {}

  static grid() {
    const attribute = (size: number) => ({ array: new Float32Array(ACROSS * ACROSS * size), count: ACROSS * ACROSS });
    return { attributes: { position: attribute(3), uv: attribute(2) }, clone: FakeMesh.grid };
  }

  /** From its left to its right, and its bottom to its top */
  get part() {
    const { array } = this.geometry.attributes.uv;
    const along = (from: number) => [...array].filter((_, i) => i % 2 === from);
    return [0, 1].map((from) => [Math.min(...along(from)), Math.max(...along(from))]);
  }
}

describe("putting a shape around the viewer", () => {
  const make = (screening: Screening) => {
    const added: FakeMesh[] = [];
    const movieScreen = new FakeMesh();
    const vr = { movieScreen, scene: { add: (mesh: FakeMesh) => added.push(mesh) } } as unknown as Vr;
    return { movieScreen, added, again: () => makeShape(vr, screening, 2, 1) };
  };

  it("shows both eyes all of it, or each its own part", () => {
    const mono = make("Fisheye190 Mono");
    expect(mono.again()).toBe(true);
    expect([mono.movieScreen.layer, mono.movieScreen.part, mono.added]).toEqual([
      0,
      [
        [0, 1],
        [0, 1],
      ],
      [],
    ]);

    const beside = make("Fisheye190 LR");
    beside.again();
    expect([beside.movieScreen.layer, beside.movieScreen.part]).toEqual([
      1,
      [
        [0, 0.5],
        [0, 1],
      ],
    ]);
    expect(beside.added.map(({ layer, part }) => [layer, part])).toEqual([
      [
        2,
        [
          [0.5, 1],
          [0, 1],
        ],
      ],
    ]);

    const above = make("Screen TB");
    above.again();
    expect(above.movieScreen.part).toEqual([
      [0, 1],
      [0.5, 1],
    ]);
    expect(above.added[0]?.part).toEqual([
      [0, 1],
      [0, 0.5],
    ]);
  });

  it("uses the same ones when it's made another size", () => {
    const { again, added } = make("Screen LR");
    again();
    again();
    expect(added).toHaveLength(1);
  });
});
