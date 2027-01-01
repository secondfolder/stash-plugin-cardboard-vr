import "./styles.css";
import { watchVrButton } from "./all-videos.ts";
import { addWindowOrientation } from "./android.ts";
import { watchForMotion } from "./display.ts";
import { phone } from "./platform.ts";
import { PlayerSession } from "./player-session.ts";
import { forgetLibraryViewer } from "./viewers.ts";
import { leaveToResume } from "./resume.ts";
import { linkShownHere } from "./scene-links.ts";
import { watchForNewBuild } from "./test-builds.ts";
import { findVr, type Player, warnOnce } from "./vr-internals.ts";
import { addVrPage } from "./vr-page.ts";

/** Stash's VR menu, which is there once a player has been set up for VR */
const VR_MENU = ".vjs-vr-selector";
const PLAYER = ".video-js";

type PlayerElement = Element & { player?: Player };

const sessions = new WeakMap<Player, PlayerSession>();
let latest: PlayerSession | undefined;

function setUp(menu: Element): void {
  const player = menu.closest<PlayerElement>(PLAYER)?.player;
  if (!player || sessions.has(player)) return;
  try {
    const vr = findVr(player);
    if (!vr) return;
    latest = new PlayerSession(player, vr);
    sessions.set(player, latest);
  } catch (error) {
    warnOnce(`Couldn't set up a player: ${error}`);
  }
}

/** Sets up what's in part of the page, itself included */
function setUpIn(part: Element | Document): void {
  const all = <T extends Element>(selector: string) => [
    ...(part instanceof Element && part.matches(selector) ? [part as T] : []),
    ...part.querySelectorAll<T>(selector),
  ];
  for (const { player } of all<PlayerElement>(PLAYER)) if (player) watchVrButton(player);
  for (const menu of all(VR_MENU)) setUp(menu);
}

function start(): void {
  // Stash could run the script twice
  const page = window as { __cardboardVr?: boolean };
  if (page.__cardboardVr) return;
  page.__cardboardVr = true;

  addVrPage(() => latest);
  if (!phone) return;

  document.documentElement.classList.add("cardboard-vr", `cardboard-vr-${phone}`);
  addWindowOrientation();
  forgetLibraryViewer();
  watchForMotion();

  new MutationObserver((changes) => {
    for (const { addedNodes } of changes) {
      for (const node of addedNodes) if (node instanceof Element) setUpIn(node);
    }
  }).observe(document.documentElement, { childList: true, subtree: true });
  setUpIn(document);
  void watchForNewBuild(() => {
    const resume = latest?.toResume();
    if (resume) leaveToResume({ ...resume, link: linkShownHere() });
    location.reload();
  });
}

start();
