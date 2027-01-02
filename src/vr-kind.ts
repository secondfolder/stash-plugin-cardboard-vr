/** How many degrees fisheye lenses for VR see */
export const FISHEYES = [180, 190, 200, 220] as const;
/**
 * What the picture goes around: so many degrees of a sphere, half of one or a little more by way of a fisheye lens, or a
 * big flat screen
 */
export type Shape = "150" | "180" | `Fisheye${(typeof FISHEYES)[number]}` | "360" | "Screen";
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

const SHAPES: Shape[] = ["150", "180", ...FISHEYES.map((wide): Shape => `Fisheye${wide}`), "360", "Screen"];

/** A type that was saved, maybe by another version of this. Undefined if there's no longer any such type */
export function readScreening(saved: string | undefined): Screening | undefined {
  const [name, layout = "Mono", ...rest] = saved?.split(" ") ?? [];
  // There used to be one width
  const shape = SHAPES.find((each) => each === (name === "Fisheye" ? "Fisheye190" : name));
  const isLayout = layout === "Mono" || layout === "LR" || layout === "TB";
  return shape && isLayout && !rest.length ? screeningOf(shape, layout) : undefined;
}

/** How many degrees around the viewer one picture goes. Undefined for a screen, which goes by its size */
export const degreesOf = (shape: Shape): number | undefined =>
  shape === "Screen" ? undefined : Number(shape.replace("Fisheye", ""));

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
/** What's been found out from one frame */
export type Frame = Likeness & { rim?: Rim };
/** How bright it is just inside the biggest circle that fits in an eye's picture, and just outside it */
export type Rim = { inside: number; outside: number };

/** Halves whose shades vary less than this, out of 255, are too plain to compare */
const PLAIN = 6;
/** Any less alike than this overall, and the details make no difference */
const UNLIKE = 0.5;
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

/** How far from the middle to look, as parts of the way to the nearest edge. Only the corners go any further */
const INSIDE = [0.75, 0.85];
const OUTSIDE = [1.15, 1.25, 1.35];
/** In how many directions. It's a few for each corner, as there are many frames to look at */
const DIRECTIONS = 64;

/** @param shadeAt What's at a place, each from 0 to 1 */
function rimOf(shadeAt: (x: number, y: number) => number): Rim {
  const average = (distances: number[]) => {
    const shades = distances.flatMap((out) =>
      Array.from({ length: DIRECTIONS }, (_, i) => {
        const turn = ((i + 0.5) / DIRECTIONS) * 2 * Math.PI;
        const [x, y] = [0.5 + (out / 2) * Math.cos(turn), 0.5 + (out / 2) * Math.sin(turn)];
        return x >= 0 && x < 1 && y >= 0 && y < 1 ? [shadeAt(x, y)] : [];
      }).flat(),
    );
    return shades.reduce((sum, shade) => sum + shade, 0) / shades.length;
  };
  return { inside: average(INSIDE), outside: average(OUTSIDE) };
}

/** Compares a frame's halves, for one at (left, top) in the picture. Undefined if it's too plain, as when faded out */
export function compareHalves(
  { pixels, width: rowLength }: Picture,
  left: number,
  top: number,
  width: number,
  height: number,
): Frame | undefined {
  const [halfWidth, halfHeight] = [Math.floor(width / 2), Math.floor(height / 2)];
  const part = (x: number, y: number, w: number, h: number) => {
    const shades: number[] = [];
    for (let row = top + y; row < top + y + h; row++) {
      for (let column = left + x; column < left + x + w; column++) shades.push(pixels[row * rowLength + column] ?? 0);
    }
    return shades;
  };
  // Whichever's nearest to being square, as a fisheye lens's picture is
  const eye: [number, number] =
    width > height ? [halfWidth, height] : height > width ? [width, halfHeight] : [width, height];
  const leftRight = likeness(part(0, 0, halfWidth, height), part(width - halfWidth, 0, halfWidth, height), halfWidth);
  const topBottom = likeness(part(0, 0, width, halfHeight), part(0, height - halfHeight, width, halfHeight), width);
  if (leftRight === undefined || topBottom === undefined) return undefined;
  const rim = rimOf((x, y) => {
    const [column, row] = [left + Math.floor(x * eye[0]), top + Math.floor(y * eye[1])];
    return pixels[row * rowLength + column] ?? 0;
  });
  return { leftRight, topBottom, rim };
}
