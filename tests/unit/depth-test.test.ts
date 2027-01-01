import { describe, expect, it } from "vitest";
import { DepthTest } from "../../src/depth-test.ts";
import { aboutX, aboutY, DEGREES, multiply } from "../../src/quaternion.ts";

const head = (right: number, up = 0) => multiply(aboutY(-right * DEGREES), aboutX(up * DEGREES));

describe("comparing how far away things seem with the pointer", () => {
  it("waits for the head to go somewhere and keep still, more or less", () => {
    const test = new DepthTest(head(0), 0);
    expect(test.frame(head(0.5), 5000)).toEqual({ is: "aiming", still: 0 });
    for (let now = 5000; now < 9000; now += 100) expect(test.frame(head(now / 200), now).is).toBe("aiming");
    test.frame(head(50), 9000);
    expect(test.frame(head(51), 10_400).is).toBe("aiming");
    expect(test.frame(head(50, 1), 10_500)).toEqual({ is: "placed" });
  });

  it("goes further to the right and nearer to the left, until looking up or down", () => {
    const test = new DepthTest(head(0), 0);
    test.frame(head(10), 0);
    expect(test.frame(head(10), 1500).is).toBe("placed");
    const times = (right: number, up = 0) => {
      const step = test.frame(head(right, up), 2000);
      return step.is === "moving" ? step.times : step.is;
    };
    expect(times(10)).toBeCloseTo(1);
    expect(times(20)).toBeCloseTo(1.5);
    expect(times(0)).toBeCloseTo(1 / 1.5);
    // On the way out it stays as it was
    expect(times(5, 15)).toBeCloseTo(1 / 1.5);
    expect(times(10, 25)).toBe("done");
    expect(times(10, -25)).toBe("done");
  });
});
