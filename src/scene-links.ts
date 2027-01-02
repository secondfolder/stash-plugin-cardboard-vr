let here: { link?: string; show: (link: string) => void } | undefined;

/**
 * For a page of ours that shows Stash's scenes, and isn't at a scene's address: has it show them, rather than Stash going
 * to them. Links are as Stash's router has them, such as `/scenes/1?qs=1&qs=2`. Returns what stops it.
 */
export function showScenesHere(show: (link: string) => void): () => void {
  const mine = { show };
  here = mine;
  return () => {
    if (here === mine) here = undefined;
  };
}

/** Keeps track of what such a page is showing */
export function shownHere(link: string | undefined): void {
  if (here) here.link = link;
}

/** As Stash's addresses have it. To Stash, 0 is to go on from where the scene was last left */
export const startAt = (time: number): string => String(Math.max(0.001, time));

/** Whether there's such a page open, even if it has nothing to show yet */
export const isOurPageOpen = (): boolean => here !== undefined;

/** What such a page is showing, if it's open */
export const linkShownHere = (): string | undefined => here?.link;

/**
 * Has Stash go to a scene without loading the page again, which would leave Cardboard mode. Stash's router looks at the
 * address when it's told the viewer has gone back or forward.
 *
 * @param time Where to start, in seconds
 * @param instead Whether it takes the place of this one in the browser's history, as the next in Stash's queue does
 */
export function goToScene(
  id: string,
  queue: string[],
  { time, instead = false }: { time?: number; instead?: boolean } = {},
): void {
  const address = new URL(`scenes/${id}`, document.baseURI);
  for (const one of queue) address.searchParams.append("qs", one);
  if (time !== undefined) address.searchParams.set("t", startAt(time));
  if (here) return here.show(`/scenes/${id}${address.search}`);
  const state = { key: Math.random().toString(36).slice(2, 8) };
  if (instead) history.replaceState(state, "", address);
  else history.pushState(state, "", address);
  window.dispatchEvent(new PopStateEvent("popstate", { state: history.state }));
}
