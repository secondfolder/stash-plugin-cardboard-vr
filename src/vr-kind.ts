/** What the picture goes around: half or all of a sphere, half of one by way of a fisheye lens, or a big flat screen */
export type Shape = "180" | "Fisheye" | "360" | "Screen";
/** Whether both eyes see all of it, or the left one sees its left half, or its top */
export type Layout = "Mono" | "LR" | "TB";
/** How to show a video as VR. "180 LR", "360 TB" and "360 Mono" are what Stash calls the ones its menu offers */
export type Kind = `${Exclude<Shape, "Screen">} ${Layout}`;
/** How to show a video: as a kind of VR, or an ordinary one on a big screen, which can also be 3D */
export type Screening = Kind | "Screen" | "Screen LR" | "Screen TB";

export function partsOf(screening: Screening): { shape: Shape; layout: Layout } {
  const [shape, layout = "Mono"] = screening.split(" ") as [Shape, Layout?];
  return { shape, layout };
}

export const screeningOf = (shape: Shape, layout: Layout): Screening =>
  shape === "Screen" ? (layout === "Mono" ? "Screen" : `Screen ${layout}`) : `${shape} ${layout}`;

/** How much of a picture each eye sees, and where the right one's starts, as parts of it from its top left */
export function eyesOf(layout: Layout): { part: { x: number; y: number }; right: { x: number; y: number } } {
  const [lr, tb] = [layout === "LR", layout === "TB"];
  return { part: { x: lr ? 0.5 : 1, y: tb ? 0.5 : 1 }, right: { x: lr ? 0.5 : 0, y: tb ? 0.5 : 0 } };
}

/** A picture in shades of grey, row by row */
export type Picture = { pixels: ArrayLike<number>; width: number; height: number };
/** How alike two halves are, from -1 to 1 */
export type Likeness = { leftRight: number; topBottom: number };

/** Halves whose shades vary less than this, out of 255, are too plain to compare */
const PLAIN = 6;
/** A stereo video's halves come out at 0.7 or more, and other halves at 0.4 or less */
const ALIKE = 0.6;
const UNLIKE = 0.5;
const CLEARLY = 0.2;
/** Alike enough that there's no need to look at the details */
const VERY_ALIKE = 0.7;
/** A stereo video's halves have details in common, at 0.2 or more. Others come out at 0.1 or less */
const SAME_DETAILS = 0.15;
/** How far around it a shade is compared with, to find the details */
const NEARBY = 4;

function spread(shades: number[]): { mean: number; deviation: number } {
  const mean = shades.reduce((sum, shade) => sum + shade, 0) / shades.length;
  return { mean, deviation: Math.sqrt(shades.reduce((sum, shade) => sum + (shade - mean) ** 2, 0) / shades.length) };
}

/** Undefined if either varies less than this */
function correlation(a: number[], b: number[], plain: number): number | undefined {
  const [one, two] = [spread(a), spread(b)];
  if (!a.length || one.deviation < plain || two.deviation < plain) return undefined;
  const together = a.reduce((sum, shade, i) => sum + (shade - one.mean) * ((b[i] ?? 0) - two.mean), 0) / a.length;
  return together / (one.deviation * two.deviation);
}

/** How each shade differs from the average of those around it, which leaves out a bright sky over dark ground */
function details(shades: number[], width: number): number[] {
  const height = shades.length / width;
  // Each is the sum of everything above and to the left, so that any block's sum takes four of them
  const sums = new Float64Array((width + 1) * (height + 1));
  const sumAt = (x: number, y: number) => sums[y * (width + 1) + x] ?? 0;
  shades.forEach((shade, i) => {
    const [x, y] = [i % width, Math.floor(i / width)];
    sums[(y + 1) * (width + 1) + x + 1] = shade + sumAt(x, y + 1) + sumAt(x + 1, y) - sumAt(x, y);
  });
  return shades.map((shade, i) => {
    const [x, y] = [i % width, Math.floor(i / width)];
    const [left, right] = [Math.max(0, x - NEARBY), Math.min(width, x + NEARBY + 1)];
    const [top, bottom] = [Math.max(0, y - NEARBY), Math.min(height, y + NEARBY + 1)];
    const around = sumAt(right, bottom) - sumAt(left, bottom) - sumAt(right, top) + sumAt(left, top);
    return shade - around / ((right - left) * (bottom - top));
  });
}

/**
 * Two different views can be fairly alike overall, as with the same sky over the same ground, so those only count as
 * alike if their details are too.
 *
 * @returns Undefined if there's too little in them to say
 */
function likeness(a: number[], b: number[], width: number): number | undefined {
  const overall = correlation(a, b, PLAIN);
  if (overall === undefined || overall < UNLIKE || overall >= VERY_ALIKE) return overall;
  const inDetail = correlation(details(a, width), details(b, width), 1);
  return inDetail === undefined || inDetail >= SAME_DETAILS ? overall : inDetail;
}

/** Compares a frame's halves, for one at (left, top) in the picture. Undefined if it's too plain, as when faded out */
export function compareHalves(
  { pixels, width: rowLength }: Picture,
  left: number,
  top: number,
  width: number,
  height: number,
): Likeness | undefined {
  const [halfWidth, halfHeight] = [Math.floor(width / 2), Math.floor(height / 2)];
  const part = (x: number, y: number, w: number, h: number) => {
    const shades: number[] = [];
    for (let row = top + y; row < top + y + h; row++) {
      for (let column = left + x; column < left + x + w; column++) shades.push(pixels[row * rowLength + column] ?? 0);
    }
    return shades;
  };
  const leftRight = likeness(part(0, 0, halfWidth, height), part(width - halfWidth, 0, halfWidth, height), halfWidth);
  const topBottom = likeness(part(0, 0, width, halfHeight), part(0, height - halfHeight, width, halfHeight), width);
  return leftRight === undefined || topBottom === undefined ? undefined : { leftRight, topBottom };
}

const median = (values: number[]) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

/** What the file's name says, going by the usual endings */
function kindFromName(name: string, allRound: boolean): Kind | undefined {
  const says = (words: string, flags = "i") =>
    new RegExp(`(^|[^a-zA-Z0-9])(${words})([^a-zA-Z0-9]|$)`, flags).test(name);
  const sideBySide = says("lr|sbs|3dh|mkx\\d+|vrca\\d+|fisheye\\d*");
  // In small letters it's a word in French
  const topBottom = says("tb|3dv") || says("OU", "");
  if (!sideBySide && !topBottom && says("360") && (allRound || says("mono"))) return "360 Mono";
  if (!sideBySide && !topBottom && says("180") && says("mono")) return "180 Mono";
  if (!topBottom && says("fisheye\\d*") && says("mono")) return "Fisheye Mono";
  if (sideBySide === topBottom) return undefined;
  return sideBySide ? "180 LR" : "360 TB";
}

/** What to show a VR video as when there's nothing to go by but its shape. Most are 180° */
export function likelyKind({ width, height }: { width: number; height: number }): Screening {
  return width && height && width / height < 1.1 ? "360 TB" : "180 LR";
}

/**
 * Works out the kind of VR. Stereo video has a nearly identical picture for each eye, and Stash has only one kind with
 * them side by side and one with them stacked. The picture counts for more than the name, which people get wrong.
 *
 * @param tagged Whether Stash has it down as VR. If not, it takes more to believe that it is: 4 in 150 ordinary videos
 * have halves that are alike, though none of those are the shape of a VR one
 * @returns Undefined if it can't tell
 */
export function guessKind(
  frames: Likeness[],
  video: { name: string; width: number; height: number },
  tagged = true,
): Screening | undefined {
  const shape = video.width / video.height;
  const allRound = shape > 1.9 && shape < 2.1;
  const square = shape > 0.9 && shape < 1.1;
  if (!tagged) {
    const guess = frames.length ? guessKind(frames, { ...video, name: "" }) : undefined;
    return (guess === "180 LR" && allRound) || (guess === "360 TB" && square) ? guess : "Screen";
  }
  const named = kindFromName(video.name, allRound);
  if (!frames.length) return named;
  const leftRight = median(frames.map((frame) => frame.leftRight));
  const topBottom = median(frames.map((frame) => frame.topBottom));
  if (leftRight >= ALIKE && leftRight > topBottom + CLEARLY) return "180 LR";
  if (topBottom >= ALIKE && topBottom > leftRight + CLEARLY) return "360 TB";
  if (named) return named;
  // A place that looks the same all round has halves that are alike both ways
  if (leftRight >= ALIKE && topBottom >= ALIKE && square) return "360 TB";
  if (leftRight >= UNLIKE || topBottom >= UNLIKE) return undefined;
  // All the way round is twice as wide as it's high. It's VR of some sort, as it's tagged
  return allRound ? "360 Mono" : "180 Mono";
}
