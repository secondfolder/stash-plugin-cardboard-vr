import { eyesOf, FISHEYES, type Frame, type Layout, type Screening, type Shape, screeningOf } from "./vr-kind.ts";

/** Why one part of the type is thought to be what it is, and what says it's something else */
export type Because = { reason: string; against?: string };
/** The most likely type. Nothing it goes by is certain, so it comes with what that was */
export type Guess = {
  screening: Screening;
  shape: Because;
  layout: Because;
  /** Whether there was too little to go by, so that it's better to ask */
  unsure?: boolean;
};

export type Clues = {
  frames: Frame[];
  /** The file's */
  name: string;
  width: number;
  height: number;
  /** The names of the scene's tags */
  tags: string[];
  /** Whether Stash has it down as VR */
  tagged: boolean;
};

/** What one clue says the shape is */
type Reading = Because & {
  shape: Shape;
  against: string;
  /** Whether it says that it's fisheye, but not how wide */
  anyAngle?: boolean;
};

/** A stereo video's halves come out at 0.7 or more, and other halves at 0.4 or less */
const ALIKE = 0.6;
const UNLIKE = 0.5;
const CLEARLY = 0.2;
/**
 * How much of the brightness just inside a fisheye picture's circle there is outside it, at most. It came out at 0.15 for
 * those that are black there, and 0.4 or more for other videos, even with dark corners
 */
const BLACK = 0.25;
/** Any darker inside it, out of 255, and there's no telling */
const LIT = 16;
/** What most VR cameras' lenses see */
const USUAL_FISHEYE = "Fisheye190";

const near = (ratio: number, to: number) => Math.abs(ratio - to) < 0.1;
const isFisheye = (shape: Shape) => shape.startsWith("Fisheye");
const median = (values: number[]) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

/** One of these words, if the name has it on its own */
const wordIn = (name: string, words: string, flags = "i"): string | undefined =>
  new RegExp(`(?:^|[^a-zA-Z0-9])(${words})(?:[^a-zA-Z0-9]|$)`, flags).exec(name)?.[1];

const fromName = (word: string): Because & { against: string } => ({
  reason: `the file name has "${word}"`,
  against: `The file name's "${word}" says otherwise`,
});

function fromTags(tags: string[]): Because & { against: string } {
  const names = tags.map((tag) => `"${tag}"`).join(" and ");
  return tags.length === 1
    ? { reason: `the scene has the tag ${names}`, against: `The tag ${names} says otherwise` }
    : { reason: `the scene has the tags ${names}`, against: `The tags ${names} say otherwise` };
}

const FISHEYE_NAMES = "fisheye\\d*|mkx\\d+|vrca\\d+|rf52";

function shapeInName(name: string): Reading | undefined {
  const code = wordIn(name, FISHEYE_NAMES);
  if (code) {
    // A lens's own name, which isn't how wide it sees
    const wide = /rf52/i.test(code) ? 190 : Number(/\d+/.exec(code)?.[0] ?? 0);
    const shape = FISHEYES.toSorted((a, b) => Math.abs(a - wide) - Math.abs(b - wide))[0];
    return { shape: wide && shape ? `Fisheye${shape}` : USUAL_FISHEYE, anyAngle: !wide, ...fromName(code) };
  }
  const [half, whole] = ["180", "360"].map((angle) => wordIn(name, `(?:vr)?${angle}(?:x180|vr)?`));
  // With both, one of them's probably something else
  if (!half === !whole) return undefined;
  return half ? { shape: "180", ...fromName(half) } : { shape: "360", ...fromName(whole ?? "") };
}

const ANGLE = /^(150|180|190|200|220|360)°$/;
const isFisheyeTag = (tag: string) => tag.trim().toLowerCase() === "fisheye";
const angleIn = (tag: string) => ANGLE.exec(tag.trim())?.[1];
/** Whether a tag says what type of VR video a scene is */
const saysType = (tag: string) => isFisheyeTag(tag) || angleIn(tag) !== undefined;

/** What the scene's tags say, and any that can't be right as well */
function shapeInTags(tags: string[], named: Reading | undefined): { reading?: Reading; against?: string } {
  const angles = tags.filter((tag) => angleIn(tag));
  const fisheye = tags.find(isFisheyeTag);
  const [wide] = angles;
  const angle = new Set(angles.map(angleIn)).size === 1 && wide ? angleIn(wide) : undefined;
  const lens = FISHEYES.find((each) => `${each}` === angle);
  const disagree =
    angle || !angles.length ? undefined : `The tags ${angles.map((each) => `"${each}"`).join(" and ")} disagree`;
  if (fisheye && wide && lens) return { reading: { shape: `Fisheye${lens}`, ...fromTags([fisheye, wide]) } };
  if (fisheye) {
    const against = disagree ?? (wide && fromTags([wide]).against);
    const says = { anyAngle: true, ...fromTags([fisheye]) };
    if (!named || named.anyAngle || !isFisheye(named.shape)) {
      return { reading: { shape: USUAL_FISHEYE, ...says }, against };
    }
    return { reading: { ...says, shape: named.shape, reason: `${says.reason}, and ${named.reason}` }, against };
  }
  if (!wide || !angle) return { against: disagree };
  // The usual sphere format is only ever 180° or 360°, so any other width over 180° is the lens's
  const shape: Shape = lens && lens > 180 ? `Fisheye${lens}` : (angle as "150" | "180" | "360");
  return { reading: { shape, ...fromTags([wide]) } };
}

/** Which of a tag and the name to go by. It's the tag, except where one's easily used for videos that it isn't quite right for */
function firstOf(tag: Reading | undefined, named: Reading | undefined, tags: string[]): Reading | undefined {
  if (!tag || !named || tags.some(isFisheyeTag)) return tag ?? named;
  // Any half of a sphere gets called 180°, and nobody puts a lens's name in by accident
  if (tag.shape === "180" && isFisheye(named.shape)) return named;
  // It may be how wide the lens saw, before it was made into the usual format
  if (isFisheye(tag.shape) && named.shape === "180") return named;
  return tag;
}

type Halves = "LR" | "TB" | "both" | "neither" | "unclear";

/** Which halves of the video are alike. Undefined if none of it could be looked at */
function alikeIn(frames: Frame[]): Halves | undefined {
  if (!frames.length) return undefined;
  const leftRight = median(frames.map((frame) => frame.leftRight));
  const topBottom = median(frames.map((frame) => frame.topBottom));
  if (leftRight >= ALIKE && leftRight > topBottom + CLEARLY) return "LR";
  if (topBottom >= ALIKE && topBottom > leftRight + CLEARLY) return "TB";
  if (leftRight >= ALIKE && topBottom >= ALIKE) return "both";
  return leftRight >= UNLIKE || topBottom >= UNLIKE ? "unclear" : "neither";
}

/** What the name says, going by the usual endings */
function layoutInName(name: string, shape: Shape | undefined): { layout: Layout; word: string } | undefined {
  const sideBySide = wordIn(name, "lr|sbs|3dh");
  // In small letters it's a word in French
  const topBottom = wordIn(name, "tb|3dv") ?? wordIn(name, "OU", "");
  if (sideBySide && topBottom) return undefined;
  if (sideBySide) return { layout: "LR", word: sideBySide };
  if (topBottom) return { layout: "TB", word: topBottom };
  // On its own it could be about anything
  const mono = shape && wordIn(name, "mono");
  if (mono) return { layout: "Mono", word: mono };
  const code = wordIn(name, FISHEYE_NAMES);
  return code ? { layout: "LR", word: code } : undefined;
}

const HALVES: Record<"LR" | "TB", string> = {
  LR: "the left and right halves look alike",
  TB: "the top and bottom halves look alike",
};
const FROM_SHAPE = "only a guess, from the video's shape";

/** How each eye's picture would have to be laid out for it to be the right shape */
function layoutFromRatio(ratio: number, shape: Shape | undefined): Layout | undefined {
  if (!shape) return undefined;
  const layouts: [number, Layout][] =
    shape === "360"
      ? [
          [2, "Mono"],
          [1, "TB"],
          [4, "LR"],
        ]
      : [
          [2, "LR"],
          [0.5, "TB"],
          [1, "Mono"],
        ];
  return layouts.find(([wide]) => near(ratio, wide))?.[1];
}

/** @param shape If something's said what it is */
function guessLayout(clues: Clues, shape: Shape | undefined): Because & { layout: Layout; unsure?: boolean } {
  const ratio = clues.width / clues.height;
  const alike = alikeIn(clues.frames);
  const named = layoutInName(clues.name, shape);
  // The picture counts for more than the name, which people get wrong
  if (alike === "LR" || alike === "TB") {
    const against = named && named.layout !== alike ? fromName(named.word).against : undefined;
    return { layout: alike, reason: HALVES[alike], against };
  }
  if (named) {
    const against = alike === "neither" && named.layout !== "Mono" ? "But the halves don't look alike" : undefined;
    return { layout: named.layout, reason: fromName(named.word).reason, against };
  }
  // A place that looks the same all round has halves that are alike both ways
  if (alike === "both" && near(ratio, 1)) return { layout: "TB", reason: HALVES.TB };
  if (alike === "neither") return { layout: "Mono", reason: "the halves don't look alike" };
  const fits = layoutFromRatio(ratio, shape);
  if (fits) return { layout: fits, reason: FROM_SHAPE };
  return ratio < 1.1
    ? { layout: "TB", reason: FROM_SHAPE, unsure: true }
    : { layout: "LR", reason: "only a guess, as most VR videos are this type", unsure: true };
}

/** Whether what each eye sees is a circle with black around it, as it is through a fisheye lens */
function isCircle({ frames, width, height }: Clues, layout: Layout): boolean {
  // Any other shape, and the circle that was looked for isn't where it'd be
  const { part } = eyesOf(layout);
  if (!near((width * part.x) / (height * part.y), 1)) return false;
  const rims = frames.flatMap(({ rim }) => rim ?? []);
  const inside = rims.reduce((sum, rim) => sum + rim.inside, 0);
  const outside = rims.reduce((sum, rim) => sum + rim.outside, 0);
  return inside > LIT * rims.length && outside < inside * BLACK;
}

const CIRCLE: Reading = {
  shape: USUAL_FISHEYE,
  anyAngle: true,
  reason: "the picture is a circle with black around it",
  against: "The picture is a circle, as fisheye ones are",
};

function shapeFromLayout(layout: Layout, ratio: number): { shape: Shape; reason: string } {
  if (layout === "LR") return { shape: "180", reason: "only a guess, as most side by side videos are" };
  if (layout === "TB") return { shape: "360", reason: "only a guess, as most top and bottom videos are" };
  // All the way round is twice as wide as it's high
  return { shape: near(ratio, 2) ? "360" : "180", reason: FROM_SHAPE };
}

/**
 * Works out the type of video, and why. Stereo video has a nearly identical picture for each eye, which tells how
 * they're laid out. The shape is harder to see, so that's by the scene's tags, or the file's name, or failing those, how
 * the picture looks.
 *
 * If nothing has it down as VR, it takes more to believe that it is: 4 in 150 ordinary videos have halves that are
 * alike, though none of those are the shape of a VR one.
 */
export function guessKind(clues: Clues): Guess {
  const { name, tags, width, height } = clues;
  const ratio = width / height;
  if (!clues.tagged && !tags.some(saysType)) {
    const alike = alikeIn(clues.frames);
    const isVr = alike === "LR" ? near(ratio, 2) : (alike === "TB" || alike === "both") && near(ratio, 1);
    if (!isVr) {
      const because = { reason: "the scene doesn't have the VR tag" };
      return { screening: "Screen", shape: because, layout: because };
    }
  }
  const named = shapeInName(name);
  const tag = shapeInTags(tags, named);
  const said = firstOf(tag.reading, named, tags);
  const { layout, unsure, ...layoutBecause } = guessLayout(clues, said?.shape);
  const circle = isCircle(clues, layout) ? CIRCLE : undefined;
  const { shape, reason } = said ?? circle ?? shapeFromLayout(layout, ratio);
  const against = [tag.reading, named, circle].flatMap((other) =>
    !other || other.shape === shape || (other.anyAngle && isFisheye(shape)) ? [] : [other.against],
  );
  return {
    screening: screeningOf(shape, layout),
    shape: { reason, against: [tag.against, ...against].filter(Boolean).join(". ") || undefined },
    layout: layoutBecause,
    unsure,
  };
}
