import { graphql, PLUGIN_ID } from "./settings.ts";

const LOOK_EVERY_MS = 4000;
/** What `yarn push:test` calls its versions */
const TEST_BUILD = /^0\.0\.0-dev\./;

/** Those, pre-releases from `develop`, and `dist/` linked into Stash, whose version has yet to be set. Releases have no dash */
const DEV_BUILD = /^\d+\.\d+\.\d+-/;

/** Stash has none for a moment while it's being replaced */
async function installed(): Promise<string | undefined> {
  const { plugins } = await graphql<{ plugins: { id: string; version?: string }[] }>("{ plugins { id version } }");
  return plugins.find(({ id }) => id === PLUGIN_ID)?.version;
}

export async function isDevBuild(): Promise<boolean> {
  return DEV_BUILD.test((await installed().catch(() => undefined)) ?? "");
}

/**
 * Says when another version has been installed, for a phone that's trying out changes. Only if this one's a test build, so
 * that nobody else's Stash is asked every few seconds, or reloads while they're watching.
 */
export async function watchForNewBuild(found: () => void): Promise<void> {
  const look = () => installed().catch(() => undefined);
  const running = await look();
  if (!running || !TEST_BUILD.test(running)) return;
  const timer = setInterval(async () => {
    // Nor while something's being written in the page
    if (document.hidden || document.activeElement?.matches("input, textarea")) return;
    const now = await look();
    if (!now || now === running) return;
    clearInterval(timer);
    found();
  }, LOOK_EVERY_MS);
}
