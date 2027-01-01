import { describe, expect, it, vi } from "vitest";
import { addGetInverse, guardVertexArray, keepColours, showVideoNotPoster } from "../../src/render-fixes.ts";
import type { Display, Matrix4, Vr } from "../../src/vr-internals.ts";

const vrWith = (matrix: object) => ({ camera: { matrixWorld: matrix } }) as unknown as Vr;

describe("addGetInverse", () => {
  it("adds the method where it's missing", () => {
    class Matrix {
      value = 0;
      copy(m: Matrix) {
        this.value = m.value;
        return this;
      }
      invert() {
        this.value = 1 / this.value;
        return this;
      }
    }
    addGetInverse(vrWith(new Matrix()));
    const from = Object.assign(new Matrix(), { value: 4 });
    const to = new Matrix() as unknown as Matrix4 & { value: number };
    to.getInverse?.(from as unknown as Matrix4);
    expect(to.value).toBe(0.25);
    expect(from.value).toBe(4);
  });

  it("leaves three.js's own alone", () => {
    const getInverse = () => {};
    class Matrix {}
    Object.assign(Matrix.prototype, { getInverse });
    addGetInverse(vrWith(new Matrix()));
    expect((Matrix.prototype as { getInverse?: unknown }).getInverse).toBe(getInverse);
  });
});

describe("keepColours", () => {
  const withColoursKept = (renderer: object, videoTexture: object) => {
    keepColours({ renderer, videoTexture } as unknown as Vr);
    return renderer;
  };

  it("stops colours that aren't marked from being changed", () => {
    expect(withColoursKept({ outputColorSpace: "srgb" }, { colorSpace: "" })).toEqual({
      outputColorSpace: "srgb-linear",
    });
  });

  it("does nothing if the library marks them, or is too old to change them", () => {
    expect(withColoursKept({ outputColorSpace: "srgb" }, { colorSpace: "srgb" })).toEqual({ outputColorSpace: "srgb" });
    expect(withColoursKept({}, {})).toEqual({});
  });
});

describe("showVideoNotPoster", () => {
  const sceneOf = (...materials: object[]) => ({
    traverse: (visit: (object: object) => void) => [{}, ...materials.map((material) => ({ material }))].forEach(visit),
  });

  it("puts the video back where a late poster has replaced it, and leaves the rest", () => {
    const [video, poster, panel] = [{}, {}, {}];
    const materials = [{ map: poster, needsUpdate: false }, { map: poster, needsUpdate: false }, { map: panel }];
    const vr = { usingPoster: true, videoTexture: video, posterTexture: poster, scene: sceneOf(...materials) };
    showVideoNotPoster(vr as unknown as Vr);
    expect(materials.map(({ map }) => map === video)).toEqual([true, true, false]);
    expect(materials[0]?.needsUpdate).toBe(true);
    expect(vr.usingPoster).toBe(false);
  });

  it("does nothing in versions without posters", () => {
    const material = { map: undefined };
    showVideoNotPoster({ scene: sceneOf(material) } as unknown as Vr);
    expect(material).toEqual({ map: undefined });
  });
});

describe("guardVertexArray", () => {
  const setUp = (submitFrame: () => void, webgl2 = true) => {
    const bound: unknown[] = ["three's"];
    const gl = {
      VERTEX_ARRAY_BINDING: 1,
      getParameter: () => bound.at(-1),
      bindVertexArray: (vertexArray: unknown) => bound.push(vertexArray),
    };
    const source = { getContext: () => (webgl2 ? gl : null) } as unknown as HTMLCanvasElement;
    const display = { isPresenting: true, layer_: { source }, submitFrame } as unknown as Display;
    return { display, bound };
  };

  it("puts the vertex array aside, then back", () => {
    let during: unknown;
    const { display, bound } = setUp(() => {
      during = bound.at(-1);
    });
    guardVertexArray(display);
    display.submitFrame();
    expect(during).toBeNull();
    expect(bound.at(-1)).toBe("three's");
  });

  it("puts it back even if drawing throws", () => {
    const { display, bound } = setUp(() => {
      throw new Error("lost");
    });
    guardVertexArray(display);
    expect(() => display.submitFrame()).toThrow("lost");
    expect(bound.at(-1)).toBe("three's");
  });

  it("just draws on WebGL 1, and only wraps a display once", () => {
    const submitFrame = vi.fn();
    const { display, bound } = setUp(submitFrame, false);
    guardVertexArray(display);
    const wrapped = display.submitFrame;
    guardVertexArray(display);
    expect(display.submitFrame).toBe(wrapped);
    display.submitFrame();
    expect(submitFrame).toHaveBeenCalledOnce();
    expect(bound).toHaveLength(1);
  });
});
