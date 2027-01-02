import { doNothing } from "./do-nothing.ts";
import { phone } from "./platform.ts";
import { PLUGIN_ID } from "./settings.ts";

/** Opened from the Home Screen, rather than in the browser */
export const isApp = (): boolean =>
  (navigator as { standalone?: boolean }).standalone === true || matchMedia("(display-mode: standalone)").matches;

const asset = (name: string) => new URL(`plugin/${PLUGIN_ID}/assets/${name}`, document.baseURI).href;
/** The page for adding the app, which can also open the VR page */
export const installPage = (): string => asset("install.html");

/** Set by install.html if it couldn't open the VR page, so as not to go back and forth for ever */
const FAILED_KEY = "cardboard-vr-own-page-failed";
const hasFailed = () => {
  try {
    return sessionStorage.getItem(FAILED_KEY) !== null;
  } catch {
    // It couldn't say if it did
    return true;
  }
};

const manifestLink = () => document.querySelector<HTMLLinkElement>('link[rel="manifest"]');

/**
 * Whether adding this page to the Home Screen would add Stash, as iPhones go by the manifest that a page had from the
 * start. `openOwnPage` opens it again with the plugin's own
 */
export const needsOwnPage = (): boolean =>
  phone === "iphone" && !isApp() && !hasFailed() && manifestLink()?.href !== asset("app.json");

/** Opens the VR page at the same address, but from the plugin's own file. See install.html */
export function openOwnPage(): void {
  const { pathname, search } = location;
  const base = new URL(document.baseURI).pathname;
  location.replace(`${installPage()}#open=${encodeURIComponent(pathname.slice(base.length) + search)}`);
}

/** Has adding the page add the plugin's app, for browsers that go by what's there now. Returns what puts it back */
export function useOwnManifest(): () => void {
  const link = manifestLink();
  const before = link?.href;
  const ours = asset("app.json");
  if (!link || !before || before === ours) return doNothing;
  link.href = ours;
  return () => {
    link.href = before;
  };
}
