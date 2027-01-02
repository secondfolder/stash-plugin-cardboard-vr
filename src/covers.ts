import { readPicture } from "./detect-kind.ts";
import { doNothing } from "./do-nothing.ts";
import { guessKind } from "./guess-kind.ts";
import { here } from "./scenes.ts";
import { compareHalves, eyesOf, partsOf, type Screening } from "./vr-kind.ts";

/** They can be as big as the video, so only small copies are kept */
const WIDTH = 440;
/** To look through for the two eyes' pictures */
const SAMPLE_WIDTH = 160;
const AT_ONCE = 3;
/** About 50 MB of them */
const KEPT = 120;

/** What to show of a picture: what it is if that's known, or only whether Stash has the video down as VR */
type Of = Screening | { tagged: boolean };
/** `instead` is for if Stash hasn't made the other */
type Wanted = { key: string; address: string; of: Of; instead?: string };

/** Which part of a cover to show. VR videos' are often a frame of the video, with a picture for each eye */
function oneEye(image: HTMLImageElement, of: Of): { width: number; height: number } {
  const { naturalWidth: width, naturalHeight: height } = image;
  const half = (kind: Screening | undefined) => {
    const { part } = eyesOf(kind ? partsOf(kind).layout : "Mono");
    return { width: width * part.x, height: height * part.y };
  };
  if (typeof of === "string") return half(of);
  const sample = { width: SAMPLE_WIDTH, height: Math.max(2, Math.round((SAMPLE_WIDTH * height) / width)) };
  const likeness = compareHalves(readPicture(image, sample.width, sample.height), 0, 0, sample.width, sample.height);
  if (!likeness) return half(undefined);
  const { screening, unsure } = guessKind({ frames: [likeness], name: "", tags: [], width, height, tagged: of.tagged });
  return half(unsure ? undefined : screening);
}

async function isPhoto(href: string): Promise<boolean> {
  const { ok, headers } = await fetch(href);
  return ok && !!headers.get("content-type")?.startsWith("image/jpeg");
}

/** Videos' covers, small enough to have many of */
export class Covers {
  /** Those used the longest ago come first. Undefined while they load, or if they couldn't */
  private readonly covers = new Map<string, HTMLCanvasElement | undefined>();
  private waiting: Wanted[] = [];
  private loading = 0;

  /** A video's, or a marker's with its video's to show instead. Undefined until it's loaded */
  get(address: string, tagged = false, instead?: string): HTMLCanvasElement | undefined {
    return this.find({ key: address, address, of: { tagged }, instead });
  }

  /** A frame of a video that's shown as this. Undefined until it's loaded, or if Stash hasn't made it */
  frame(address: string, screening: Screening | undefined): HTMLCanvasElement | undefined {
    const of = screening ?? "Screen";
    return this.find({ key: `${of} ${address}`, address, of });
  }

  private find(wanted: Wanted): HTMLCanvasElement | undefined {
    const { key } = wanted;
    const cover = this.covers.get(key);
    if (cover) {
      this.covers.delete(key);
      this.covers.set(key, cover);
    } else if (!this.covers.has(key)) {
      this.covers.set(key, undefined);
      this.waiting.push(wanted);
      // Any that have been scrolled past can wait until they're seen again
      for (const passed of this.waiting.splice(0, this.waiting.length - 16)) this.covers.delete(passed.key);
      this.loadNext();
    }
    return cover;
  }

  /** Lets go of them all */
  clear(): void {
    this.covers.clear();
    this.waiting = [];
  }

  private loadNext(): void {
    if (this.loading >= AT_ONCE) return;
    // What's been asked for last is what's being looked at
    const next = this.waiting.pop();
    if (!next) return;
    this.loading++;
    void this.load(next)
      .catch(doNothing)
      .finally(() => {
        this.loading--;
        this.loadNext();
      });
    this.loadNext();
  }

  private async load({ key, address, of, instead }: Wanted): Promise<void> {
    let { href } = here(address);
    // Stash has a stand-in for a frame it hasn't made, which is a PNG
    if ((typeof of === "string" || instead) && !(await isPhoto(href))) {
      if (!instead) return;
      ({ href } = here(instead));
    }
    const image = new Image();
    image.src = href;
    await image.decode();
    if (!this.covers.has(key)) return;
    const { width, height } = oneEye(image, of);
    const canvas = document.createElement("canvas");
    canvas.width = Math.min(WIDTH, Math.round(width));
    canvas.height = Math.round((canvas.width * height) / width);
    canvas.getContext("2d")?.drawImage(image, 0, 0, width, height, 0, 0, canvas.width, canvas.height);
    this.covers.set(key, canvas);
    for (const old of this.covers.keys()) {
      if (this.covers.size <= KEPT) break;
      this.covers.delete(old);
    }
  }
}
