import { describe, expect, it, vi } from "vitest";
import { addGetInverse, guardVertexArray } from "../../src/render-fixes.ts";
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
