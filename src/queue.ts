/** One of the videos in Stash's queue */
export type Queued = {
  /** Its place in the whole queue, from 1 */
  number: number;
  title: string;
  /** Where its cover is */
  picture?: string;
  /** What to show if Stash hasn't made that */
  instead?: string;
  current: boolean;
};

/** Long enough not to be looking through the page for every frame */
const READ_EVERY_MS = 250;
/** How long Stash gets to load more, before asking again */
const LOAD_AGAIN_MS = 3000;

/**
 * Stash's queue, as it lists it beside the video. That's there even when it can't be seen. It's the only place that has
 * the queue as it is, and choosing from it there keeps the queue going.
 */
export class Queue {
  private items: (Queued & { link: HTMLElement })[] = [];
  private readAt = -Infinity;
  private askedAt = -Infinity;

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
    return this.items.length > 1 || this.goesOn(1, now) || this.goesOn(-1, now);
  }

  /** The numbers of the first and last that Stash has loaded, and of the one that's playing */
  known(now: number): { first: number; last: number; current: number } {
    this.read(now);
    const first = this.items[0]?.number ?? 1;
    const current = this.items.find((item) => item.current)?.number ?? first;
    return { first, last: this.items.at(-1)?.number ?? 0, current };
  }

  /** Whether there's another in that direction, if only once Stash has loaded more. 1 is for later ones, and -1 for earlier */
  goesOn(direction: 1 | -1, now: number): boolean {
    const { first, last, current } = this.known(now);
    if (!this.items.some((item) => item.current)) return false;
    return direction === 1 ? current < last || !!this.moreOf("later") : current > first || !!this.moreOf("earlier");
  }

  /** Those from one number to another. If that's beyond what Stash has loaded, it's told to load more */
  between(from: number, to: number, now: number): Queued[] {
    const { first, last } = this.known(now);
    const more = from < first ? this.moreOf("earlier") : to > last ? this.moreOf("later") : undefined;
    if (more && now - this.askedAt > LOAD_AGAIN_MS) {
      this.askedAt = now;
      more.click();
    }
    return this.items.filter(({ number }) => number >= from && number <= to).map(({ link, ...item }) => item);
  }

  play(number: number): void {
    this.items.find((item) => item.number === number)?.link.click();
  }

  /** Stash has a button at each end of the list for the rest, if it hasn't loaded them all */
  private moreOf(end: "earlier" | "later"): HTMLButtonElement | undefined {
    const list = document.querySelector("#queue-content ol");
    const beside = end === "earlier" ? list?.previousElementSibling : list?.nextElementSibling;
    return beside?.querySelector("button") ?? undefined;
  }
}
