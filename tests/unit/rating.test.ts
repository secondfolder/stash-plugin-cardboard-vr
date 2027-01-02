import { expect, it } from "vitest";
import { ratingWords, readSystem, stepped, USUAL_SYSTEM } from "../../src/rating.ts";

it("goes by how Stash is set to show ratings", () => {
  const read = (type?: string, starPrecision?: string) => readSystem({ ratingSystemOptions: { type, starPrecision } });
  expect(readSystem(undefined)).toEqual(USUAL_SYSTEM);
  expect(read("stars", "half")).toEqual({ kind: "stars", step: 10 });
  expect(read("stars", "another")).toEqual(USUAL_SYSTEM);
  expect(read("decimal", "full")).toEqual({ kind: "decimal", step: 5 });
});

it("says what the rating is, whoever gave it", () => {
  expect([20, 60, 75, 62].map((rating) => ratingWords(rating, USUAL_SYSTEM))).toEqual([
    "1 star",
    "3 stars",
    "3.75 stars",
    "3.1 stars",
  ]);
  expect(ratingWords(85, { kind: "decimal", step: 5 })).toBe("8.5 out of 10");
});

it("stays between one step and the most there is", () => {
  const system = { kind: "stars", step: 10 } as const;
  expect([stepped(0, 1, system), stepped(10, -1, system), stepped(95, 1, system)]).toEqual([10, 10, 100]);
});
