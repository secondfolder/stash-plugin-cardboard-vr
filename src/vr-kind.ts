/** The kinds of VR that Stash's menu offers, as it names them */
export type Kind = "180 LR" | "360 TB" | "360 Mono";
/** How to show a video: as a kind of VR, or an ordinary one on a big screen */
export type Screening = Kind | "Screen";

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

function spread(shades: number[]): { mean: number; deviation: number } {
  const mean = shades.reduce((sum, shade) => sum + shade, 0) / shades.length;
  return { mean, deviation: Math.sqrt(shades.reduce((sum, shade) => sum + (shade - mean) ** 2, 0) / shades.length) };
}

/** Undefined if there's too little in them to say */
function likeness(a: number[], b: number[]): number | undefined {
  const [one, two] = [spread(a), spread(b)];
  if (!a.length || one.deviation < PLAIN || two.deviation < PLAIN) return undefined;
  const together = a.reduce((sum, shade, i) => sum + (shade - one.mean) * ((b[i] ?? 0) - two.mean), 0) / a.length;
  return together / (one.deviation * two.deviation);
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
  const leftRight = likeness(part(0, 0, halfWidth, height), part(width - halfWidth, 0, halfWidth, height));
  const topBottom = likeness(part(0, 0, width, halfHeight), part(0, height - halfHeight, width, halfHeight));
  return leftRight === undefined || topBottom === undefined ? undefined : { leftRight, topBottom };
}

const median = (values: number[]) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

/** What the file's name says, going by the usual endings */
function kindFromName(name: string): Kind | undefined {
  const says = (words: string, flags = "i") =>
    new RegExp(`(^|[^a-zA-Z0-9])(${words})([^a-zA-Z0-9]|$)`, flags).test(name);
  const sideBySide = says("lr|sbs|3dh|mkx\\d+|vrca\\d+|fisheye\\d*");
  // In small letters it's a word in French
  const topBottom = says("tb|3dv") || says("OU", "");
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
  if (!tagged) {
    const guess = frames.length ? guessKind(frames, { ...video, name: "" }) : undefined;
    const square = shape > 0.9 && shape < 1.1;
    return (guess === "180 LR" && allRound) || (guess === "360 TB" && square) ? guess : "Screen";
  }
  const named = kindFromName(video.name);
  if (!frames.length) return named;
  const leftRight = median(frames.map((frame) => frame.leftRight));
  const topBottom = median(frames.map((frame) => frame.topBottom));
  if (leftRight >= ALIKE && leftRight > topBottom + CLEARLY) return "180 LR";
  if (topBottom >= ALIKE && topBottom > leftRight + CLEARLY) return "360 TB";
  if (named) return named;
  if (leftRight >= UNLIKE || topBottom >= UNLIKE) return undefined;
  // All the way round is twice as wide as it's high. Otherwise it's not VR at all
  return allRound ? "360 Mono" : "Screen";
}
