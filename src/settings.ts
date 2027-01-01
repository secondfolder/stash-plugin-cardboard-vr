import { LENSES_MM } from "./menu.ts";
import { warnOnce } from "./vr-internals.ts";

/** The plugin's id, which is its manifest's file name */
export const PLUGIN_ID = "cardboard-vr";

export type Settings = {
  enterAutomatically: boolean;
  /** Whether videos that aren't tagged as VR get the VR button too */
  allVideos: boolean;
  headControls: boolean;
  /** Undefined to use the viewer's own */
  lensDistanceMm?: number;
};

export const DEFAULT_SETTINGS: Settings = { enterAutomatically: true, allVideos: false, headControls: true };

/** Stash leaves out what's never been saved, and saves 0 for a number that's been cleared */
export function parseSettings(saved: Record<string, unknown> = {}): Settings {
  const distance = saved.lensDistance;
  // Any other is a mistake, such as having been measured in centimetres
  const isPossible = typeof distance === "number" && distance >= LENSES_MM.least && distance <= LENSES_MM.most;
  if (distance && !isPossible) {
    warnOnce(
      `The distance between lenses should be from ${LENSES_MM.least} to ${LENSES_MM.most} mm, so it isn't used.`,
    );
  }
  return {
    enterAutomatically: saved.stayOut !== true,
    allVideos: saved.allVideos === true,
    headControls: saved.noHeadControls !== true,
    lensDistanceMm: isPossible ? distance : undefined,
  };
}

let current = DEFAULT_SETTINGS;
/** The lens distance, while it's yet to be saved. It counts for more than what Stash still has */
let unsaved: number | undefined;
let saving: ReturnType<typeof setTimeout> | undefined;
const SAVE_AFTER_MS = 700;
export const settings = () => current;

export async function graphql<T>(query: string, variables: object = {}): Promise<T> {
  const response = await fetch(new URL("graphql", document.baseURI), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  const { data, errors } = await response.json();
  if (errors?.length) throw new Error(errors[0].message);
  return data;
}

export async function savedSettings(): Promise<Record<string, unknown> | undefined> {
  // Only this plugin's, as others' can hold passwords
  const query = `{ configuration { plugins(include: ["${PLUGIN_ID}"]) } }`;
  type Saved = { configuration: { plugins: Record<string, Record<string, unknown>> } };
  return (await graphql<Saved>(query)).configuration.plugins[PLUGIN_ID];
}

export async function saveSettings(changed: Record<string, unknown>): Promise<void> {
  // It replaces all of them
  const input = { ...(await savedSettings()), ...changed };
  const query = "mutation ($id: ID!, $input: Map!) { configurePlugin(plugin_id: $id, input: $input) }";
  await graphql(query, { id: PLUGIN_ID, input });
}

/** Changes it at once, and in Stash's settings once it's stopped changing */
export function setLensDistance(mm: number): void {
  unsaved = mm;
  current = { ...current, lensDistanceMm: mm };
  clearTimeout(saving);
  saving = setTimeout(() => void saveLensDistance(mm), SAVE_AFTER_MS);
}

async function saveLensDistance(mm: number): Promise<void> {
  try {
    await saveSettings({ lensDistance: mm });
    if (unsaved === mm) unsaved = undefined;
  } catch (error) {
    warnOnce(`Couldn't save the distance between lenses: ${error}`);
  }
}

/** Stash doesn't tell open pages when settings change, so call this whenever they may be about to matter */
export async function loadSettings(): Promise<Settings> {
  try {
    current = parseSettings(await savedSettings());
    if (unsaved) current.lensDistanceMm = unsaved;
  } catch (error) {
    warnOnce(`Couldn't read the settings: ${error}`);
  }
  return current;
}
