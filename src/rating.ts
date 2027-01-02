/** How Stash has been set to show ratings, which are from 0 to 100 whatever that is */
export type RatingSystem = {
  /** Out of 5 stars, or out of 10 */
  kind: "stars" | "decimal";
  /** The smallest change, out of 100 */
  step: number;
};

export const USUAL_SYSTEM: RatingSystem = { kind: "stars", step: 20 };
const STEPS: Record<string, number> = { full: 20, half: 10, quarter: 5, tenth: 2 };
/** Stash goes by tenths of a point there, which would take all day */
const DECIMAL_STEP = 5;

type Saved = { ratingSystemOptions?: { type?: string; starPrecision?: string } };

export function readSystem(saved: Saved | undefined): RatingSystem {
  const { type, starPrecision = "" } = saved?.ratingSystemOptions ?? {};
  if (type === "decimal") return { kind: "decimal", step: DECIMAL_STEP };
  return { kind: "stars", step: STEPS[starPrecision] ?? USUAL_SYSTEM.step };
}

/** As many decimals as it needs */
const number = (value: number) => String(Number(value.toFixed(2)));

export function ratingWords(rating: number, { kind }: RatingSystem): string {
  if (kind === "decimal") return `${number(rating / 10)} out of 10`;
  return `${number(rating / 20)} ${rating === 20 ? "star" : "stars"}`;
}

/** So much more or less than the rating now, without going past either end. The least there is, is one step */
export const stepped = (rating: number, by: number, { step }: RatingSystem): number =>
  Math.max(step, Math.min(100, rating + by * step));
