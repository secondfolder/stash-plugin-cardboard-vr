import "./styles.css";
import { watchForMotion } from "./display.ts";
import { PlayerSession } from "./player-session.ts";
import { forgetLibraryViewer } from "./viewers.ts";
import { findVr, type Player, warnOnce } from "./vr-internals.ts";

/** Stash's VR menu, which is there once a player has been set up for VR */
const VR_MENU = ".vjs-vr-selector";

const sessions = new WeakMap<Player, PlayerSession>();

function setUp(menu: Element): void {
  const player = (menu.closest(".video-js") as (Element & { player?: Player }) | null)?.player;
  if (!player || sessions.has(player)) return;
  try {
    const vr = findVr(player);
    if (vr) sessions.set(player, new PlayerSession(player, vr));
  } catch (error) {
    warnOnce(`Couldn't set up a player: ${error}`);
  }
}

function start(): void {
  // The same test the VR library uses for whether to offer Cardboard mode without fullscreen
  if (!/iPhone|iPod/.test(navigator.platform)) return;
  // Stash could run the script twice
  const page = window as { __cardboardVr?: boolean };
  if (page.__cardboardVr) return;
  page.__cardboardVr = true;

  document.documentElement.classList.add("cardboard-vr");
  forgetLibraryViewer();
  watchForMotion();

  new MutationObserver((changes) => {
    for (const { addedNodes } of changes) {
      for (const node of addedNodes) {
        if (!(node instanceof Element)) continue;
        if (node.matches(VR_MENU)) setUp(node);
        else for (const menu of node.querySelectorAll(VR_MENU)) setUp(menu);
      }
    }
  }).observe(document.documentElement, { childList: true, subtree: true });
  for (const menu of document.querySelectorAll(VR_MENU)) setUp(menu);
}

start();
