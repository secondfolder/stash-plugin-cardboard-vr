import { warnOnce } from "./vr-internals.ts";

/** The plugin's id, which is its manifest's file name */
const PLUGIN_ID = "cardboard-vr";

export type Settings = {
  enterAutomatically: boolean;
  /** Undefined to use the viewer's own */
  lensDistanceMm?: number;
};

export const DEFAULT_SETTINGS: Settings = { enterAutomatically: true };

/** Stash leaves out what's never been saved, and saves 0 for a number that's been cleared */
export function parseSettings(saved: Record<string, unknown> = {}): Settings {
  const distance = saved.lensDistance;
  return {
    enterAutomatically: saved.stayOut !== true,
    lensDistanceMm: typeof distance === "number" && distance > 0 ? distance : undefined,
  };
}

let current = DEFAULT_SETTINGS;
export const settings = () => current;

export async function graphql<T>(query: string, variables: object = {}): Promise<T> {
  const response = await fetch(new URL("graphql", document.baseURI), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  return (await response.json()).data;
}

/** Stash doesn't tell open pages when settings change, so call this whenever they may be about to matter */
export async function loadSettings(): Promise<Settings> {
  try {
    // Only this plugin's, as others' can hold passwords
    const query = `{ configuration { plugins(include: ["${PLUGIN_ID}"]) } }`;
    type Saved = { configuration: { plugins: Record<string, Record<string, unknown>> } };
    const { configuration } = await graphql<Saved>(query);
    current = parseSettings(configuration.plugins[PLUGIN_ID]);
  } catch (error) {
    warnOnce(`Couldn't read the settings: ${error}`);
  }
  return current;
}
