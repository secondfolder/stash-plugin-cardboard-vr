import { readPicture } from "./detect-kind.ts";
import { doNothing } from "./do-nothing.ts";
import { here } from "./scenes.ts";
import { compareHalves, guessKind } from "./vr-kind.ts";

/** They can be as big as the video, so only small copies are kept */
const WIDTH = 440;
/** To look through for the two eyes' pictures */
const SAMPLE_WIDTH = 160;
const AT_ONCE = 3;
/** About 50 MB of them */
const KEPT = 120;

/** Which part of a cover to show. VR videos' are often a frame of the video, with a picture for each eye */
function oneEye(image: HTMLImageElement, tagged: boolean): { width: number; height: number } {
  const { naturalWidth: width, naturalHeight: height } = image;
  const sample = { width: SAMPLE_WIDTH, height: Math.max(2, Math.round((SAMPLE_WIDTH * height) / width)) };
  const likeness = compareHalves(readPicture(image, sample.width, sample.height), 0, 0, sample.width, sample.height);
  const kind = likeness && guessKind([likeness], { name: "", width, height }, tagged);
  if (kind === "180 LR") return { width: width / 2, height };
  return kind === "360 TB" ? { width, height: height / 2 } : { width, height };
}

/** Videos' covers, small enough to have many of */
export class Covers {
  /** Those used the longest ago come first. Undefined while they load, or if they couldn't */
  private readonly covers = new Map<string, HTMLCanvasElement | undefined>();
  private waiting: { address: string; tagged: boolean }[] = [];
  private loading = 0;

  /**
   * Undefined until it's loaded
   *
   * @param tagged Whether Stash has the video down as VR
   */
  get(address: string, tagged = false): HTMLCanvasElement | undefined {
    const cover = this.covers.get(address);
    if (cover) {
      this.covers.delete(address);
      this.covers.set(address, cover);
    } else if (!this.covers.has(address)) {
      this.covers.set(address, undefined);
      this.waiting.push({ address, tagged });
      // Any that have been scrolled past can wait until they're seen again
      for (const { address: passed } of this.waiting.splice(0, this.waiting.length - 16)) this.covers.delete(passed);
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
    void this.load(next.address, next.tagged)
      .catch(doNothing)
      .finally(() => {
        this.loading--;
        this.loadNext();
      });
    this.loadNext();
  }

  private async load(address: string, tagged: boolean): Promise<void> {
    const image = new Image();
    image.src = here(address).href;
    await image.decode();
    if (!this.covers.has(address)) return;
    const { width, height } = oneEye(image, tagged);
    const canvas = document.createElement("canvas");
    canvas.width = Math.min(WIDTH, Math.round(width));
    canvas.height = Math.round((canvas.width * height) / width);
    canvas.getContext("2d")?.drawImage(image, 0, 0, width, height, 0, 0, canvas.width, canvas.height);
    this.covers.set(address, canvas);
    for (const old of this.covers.keys()) {
      if (this.covers.size <= KEPT) break;
      this.covers.delete(old);
    }
  }
}
