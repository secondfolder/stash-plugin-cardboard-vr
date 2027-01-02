import { isOurPageOpen } from "./scene-links.ts";
import { loadSettings, settings } from "./settings.ts";
import type { Player } from "./vr-internals.ts";

const tags = new WeakMap<Player, { tagged: boolean }>();

/** Whether Stash has the player's video down as VR */
export const isTagged = (player: Player): boolean => tags.get(player)?.tagged ?? true;

const inCardboardMode = () => document.documentElement.classList.contains("cardboard-vr-on");

/**
 * Has Stash show its VR button for every video, if that's been asked for or it's on our own page. Also keeps it from being taken away in
 * Cardboard mode, which would turn VR off when the next video isn't a VR one.
 */
export function watchVrButton(player: Player): void {
  if (tags.has(player) || !player.usingPlugin?.("vrMenu")) return;
  const menu = player.vrMenu?.();
  if (!menu?.setShowButton) return;
  const state = { tagged: !!menu.showButton };
  tags.set(player, state);
  const setShowButton = menu.setShowButton;
  menu.setShowButton = (show) => {
    state.tagged = show;
    setShowButton.call(menu, show || settings().allVideos || inCardboardMode() || isOurPageOpen());
  };
  void loadSettings().then(({ allVideos }) => {
    if (allVideos || isOurPageOpen()) menu.setShowButton(state.tagged);
  });
}
