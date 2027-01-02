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

/** Whether there's such a page open, even if it has nothing to show yet */
export const isOurPageOpen = (): boolean => here !== undefined;

/** What such a page is showing, if it's open */
export const linkShownHere = (): string | undefined => here?.link;

/**
 * Has Stash go to a scene without loading the page again, which would leave Cardboard mode. Stash's router looks at the
 * address when it's told the viewer has gone back or forward.
 */
export function goToScene(id: string, queue: string[]): void {
  const address = new URL(`scenes/${id}`, document.baseURI);
  for (const one of queue) address.searchParams.append("qs", one);
  if (here) return here.show(`/scenes/${id}${address.search}`);
  history.pushState({ key: Math.random().toString(36).slice(2, 8) }, "", address);
  window.dispatchEvent(new PopStateEvent("popstate", { state: history.state }));
}
