import { doNothing } from "./do-nothing.ts";
import { here } from "./scenes.ts";

/** One of the videos in Stash's queue */
export type Queued = {
  /** Its place in the whole queue, from 1 */
  number: number;
  title: string;
  /** Where its cover is */
  picture?: string;
  current: boolean;
};

/** Long enough not to be looking through the page for every frame */
const READ_EVERY_MS = 250;
/** How many are shown at once */
export const SHOWN = 5;

/**
 * Stash's queue, as it lists it beside the video. That's there even when it can't be seen. It's the only place that has
 * the queue as it is, and choosing from it there keeps the queue going.
 */
export class Queue {
  private items: (Queued & { link: HTMLElement })[] = [];
  private readAt = -Infinity;
  /** The first of those that are shown */
  private first = 1;
  private readonly pictures = new Map<string, HTMLImageElement | undefined>();

  private read(now: number): void {
    if (now - this.readAt < READ_EVERY_MS) return;
    this.readAt = now;
    const list = document.querySelector<HTMLOListElement>("#queue-content ol");
    this.items = [...(list?.querySelectorAll("li") ?? [])].flatMap((item, i) => {
      const link = item.querySelector("a");
      if (!list || !link) return [];
      return {
        number: Math.max(1, list.start) + i,
        title: item.querySelector(".queue-scene-title")?.textContent?.trim() || "Untitled",
        picture: item.querySelector("img")?.getAttribute("src") || undefined,
        current: item.classList.contains("current"),
        link,
      };
    });
  }

  /** Whether there's anything else in it */
  exists(now: number): boolean {
    this.read(now);
    return this.items.length > 1;
  }

  /** Starts with the current one in the middle */
  open(now: number): void {
    this.readAt = -Infinity;
    this.read(now);
    const current = this.items.find((item) => item.current)?.number ?? 1;
    const last = this.items.at(-1)?.number ?? 1;
    this.first = Math.max(
      1,
      Math.min(current - Math.floor(SHOWN / 2), this.moreOf("later") ? Infinity : last - SHOWN + 1),
    );
    this.loadRest();
  }

  /** Lets go of the pictures */
  close(): void {
    this.pictures.clear();
  }

  shown(now: number): { items: Queued[]; earlier: boolean; later: boolean } {
    this.read(now);
    const items = this.items
      .filter(({ number }) => number >= this.first && number < this.first + SHOWN)
      .map(({ link, ...item }) => item);
    const last = this.items.at(-1)?.number ?? 0;
    return { items, earlier: this.first > 1, later: last >= this.first + SHOWN || !!this.moreOf("later") };
  }

  /** @param direction 1 for later ones, -1 for earlier */
  turn(direction: 1 | -1): void {
    this.first = Math.max(1, this.first + direction * SHOWN);
    this.loadRest();
  }

  play(number: number): void {
    this.items.find((item) => item.number === number)?.link.click();
  }

  /** Undefined until it's loaded */
  picture(address: string): HTMLImageElement | undefined {
    if (!this.pictures.has(address)) {
      this.pictures.set(address, undefined);
      const image = new Image();
      image.src = here(address).href;
      image.decode().then(() => this.pictures.has(address) && this.pictures.set(address, image), doNothing);
    }
    return this.pictures.get(address);
  }

  /** Stash has a button at each end of the list for the rest, if it hasn't loaded them all */
  private moreOf(end: "earlier" | "later"): HTMLButtonElement | undefined {
    const list = document.querySelector("#queue-content ol");
    const beside = end === "earlier" ? list?.previousElementSibling : list?.nextElementSibling;
    return beside?.querySelector("button") ?? undefined;
  }

  private loadRest(): void {
    if (this.first < (this.items[0]?.number ?? 1)) this.moreOf("earlier")?.click();
    if (this.first + SHOWN - 1 > (this.items.at(-1)?.number ?? 0)) this.moreOf("later")?.click();
  }
}
