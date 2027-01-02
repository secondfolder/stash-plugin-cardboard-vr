import { type Order, tagged } from "./find-scenes.ts";
import { graphql } from "./settings.ts";

/** What to look for */
export type Kind = "scenes" | "markers";
/** A filter that's been saved in Stash */
export type SavedFilter = { id: string; name: string };
/** What it finds, as Stash's API has it */
export type Finds = { q?: string; sort: string; direction: Order["direction"]; rules: object };

const MODES: Record<Kind, string> = { scenes: "SCENES", markers: "SCENE_MARKERS" };
/** What Stash's own lists start with */
const USUAL_ORDER = {
  scenes: { sort: "date", direction: "DESC" },
  markers: { sort: "title", direction: "ASC" },
} as const;

export async function listSavedFilters(kind: Kind): Promise<SavedFilter[]> {
  const query = `{ findSavedFilters(mode: ${MODES[kind]}) { id name } }`;
  const { findSavedFilters } = await graphql<{ findSavedFilters: SavedFilter[] }>(query);
  return findSavedFilters.toSorted((a, b) => a.name.localeCompare(b.name));
}

/** Undefined if it's no longer there */
export async function loadSavedFilter(id: string, kind: Kind): Promise<(SavedFilter & Finds) | undefined> {
  type Saved = SavedFilter & {
    find_filter?: { q?: string; sort?: string; direction?: Order["direction"] };
    object_filter?: Record<string, unknown>;
  };
  // By the list, as Stash can count asking for one that isn't there as an error
  const query = `{
    findSavedFilters(mode: ${MODES[kind]}) { id name find_filter { q sort direction } object_filter }
  }`;
  const { findSavedFilters } = await graphql<{ findSavedFilters: Saved[] }>(query);
  const saved = findSavedFilters.find((each) => each.id === id);
  if (!saved) return undefined;
  const { name, find_filter: find, object_filter: rules } = saved;
  const { sort, direction } = USUAL_ORDER[kind];
  const order = { sort: find?.sort || sort, direction: find?.direction ?? direction };
  return { id, name, q: find?.q || undefined, ...order, rules: asInput(rules ?? {}) };
}

const RESOLUTIONS: Record<string, string> = {
  "144p": "VERY_LOW",
  "240p": "LOW",
  "360p": "R360P",
  "480p": "STANDARD",
  "540p": "WEB_HD",
  "720p": "STANDARD_HD",
  "1080p": "FULL_HD",
  "1440p": "QUAD_HD",
  "4k": "FOUR_K",
  "5k": "FIVE_K",
  "6k": "SIX_K",
  "7k": "SEVEN_K",
  "8k": "EIGHT_K",
  Huge: "HUGE",
};
const LANGUAGES: Record<string, string> = {
  Deutsche: "de",
  English: "en",
  Español: "es",
  Français: "fr",
  Italiano: "it",
  日本: "ja",
  한국인: "ko",
  Holandés: "nl",
  Português: "pt",
  Русский: "ru",
  Unknown: "00",
};

// biome-ignore lint/suspicious/noExplicitAny: each kind of rule has a shape of its own
type Rule = { modifier: string; value?: any; value2?: unknown };
type Labelled = { id: string };
const ids = (items: Labelled[] = []) => items.map(({ id }) => id);

/** Things chosen from a list, such as tags, with any that are left out */
function chosen({ modifier, value }: Rule): object {
  const isLeavingOut = modifier === "EXCLUDES";
  const items = ids(value.items);
  const excluded = ids(value.excluded);
  return {
    value: isLeavingOut ? [] : items,
    excludes: isLeavingOut ? [...excluded, ...items] : excluded,
    modifier: isLeavingOut ? "INCLUDES" : modifier,
    ...("depth" in value && { depth: modifier === "EQUALS" ? 0 : (value.depth ?? 0) }),
  };
}

/** Times are saved with a space in the middle */
const asTime = (value: unknown) =>
  typeof value === "string" ? value.trim().replace(/^(\d{4}-\d\d-\d\d) (\d\d:\d\d)$/, "$1T$2") : value;

const TIMES = [
  ...["last_played_at", "created_at", "updated_at", "date", "production_date"],
  // Markers' own
  ...["scene_date", "scene_created_at", "scene_updated_at"],
];

function usual(name: string, rule: Rule): object {
  const { modifier, value } = rule;
  if (Array.isArray(value)) return { value: ids(value), modifier };
  if (value && typeof value === "object" && ("items" in value || "excluded" in value)) return chosen(rule);
  // A number or a time, which can have another that it goes up to
  const from = value && typeof value === "object" ? value : { value, value2: rule.value2 };
  // Without one, it's whether there is any, and Stash still has to be given something
  const isNumber = value && typeof value === "object" && !TIMES.includes(name);
  const first = from.value ?? (isNumber ? 0 : "");
  const hasSecond = from.value2 !== undefined && from.value2 !== null;
  return { value: asTime(first), modifier, ...(hasSecond && { value2: asTime(from.value2) }) };
}

const isYes = ({ value }: Rule) => String(value) === "true";

/** The rules that aren't like the rest. What they give goes in with the others */
const SPECIAL: Record<string, (rule: Rule) => object> = {
  organized: (rule) => ({ organized: isYes(rule) }),
  interactive: (rule) => ({ interactive: isYes(rule) }),
  performer_favorite: (rule) => ({ performer_favorite: isYes(rule) }),
  has_markers: ({ value }) => ({ has_markers: String(value) }),
  is_missing: ({ value }) => ({ is_missing: value }),
  resolution: ({ value, modifier }) => ({ resolution: { value: RESOLUTIONS[value], modifier } }),
  orientation: ({ value }) => ({
    orientation: { value: [value].flat().map((each: string) => each.toUpperCase()) },
  }),
  captions: ({ value, modifier }) => ({ captions: { value: LANGUAGES[value] ?? "", modifier } }),
  duplicated: (rule) => {
    const value = rule.value ?? (({ modifier, ...rest }) => rest)(rule);
    return { duplicated: typeof value === "object" ? value : { duplicated: isYes(rule) } };
  },
  phash_distance: ({ value, modifier }) => ({
    phash_distance: { ...(typeof value === "object" ? value : { value }), modifier },
  }),
  stash_id_endpoint: ({ value, modifier }) => ({
    stash_id_endpoint: { endpoint: value?.endpoint, stash_id: value?.stashID, modifier },
  }),
  folder: (rule) => ({ files_filter: { parent_folder: usual("folder", rule) } }),
  // A list of its own, just as Stash takes it
  custom_fields: (rule) => ({ custom_fields: rule }),
};

/** Stash keeps filters the way its page has them, and doesn't take them like that. Its page does the same as this */
export function asInput(rules: Record<string, unknown>): object {
  return Object.assign(
    {},
    ...Object.entries(rules).map(([name, each]) => {
      const rule = each as Rule;
      return SPECIAL[name]?.(rule) ?? { [name]: usual(name, rule) };
    }),
  );
}

type Tags = { value: string[]; excludes?: string[]; modifier: string; depth?: number };

/**
 * What a filter finds, but only what also goes by other rules, and has a tag or doesn't. Stash mixes up two rules about
 * tags in the same search, unless one's for having some and the other's for not having some
 */
export function narrowed(scenes: object, rest: object, by?: { tag: string; has: boolean }): object {
  const { tags } = scenes as { tags?: Tags };
  const and = (more: object) => ({ ...scenes, ...(Object.keys(more).length && { AND: more }) });
  if (!by) return and(rest);
  const without = { tags: tagged(by.tag, "EXCLUDES") };
  if (!tags?.excludes?.length) return and({ ...rest, ...(by.has ? { NOT: without } : without) });

  // It already has a rule for not having some, so it has to go in that one
  const one = ({ value = tags.value, excludes = tags.excludes, modifier = tags.modifier }: Partial<Tags>) => ({
    ...and(rest),
    tags: { ...tags, value, excludes, modifier },
  });
  if (!by.has) return one({ excludes: [...tags.excludes, by.tag] });
  if (tags.value.includes(by.tag) && tags.modifier === "INCLUDES") return one({ value: [by.tag] });
  if (tags.value.length < 2 || tags.modifier === "INCLUDES_ALL")
    return one({ value: [...new Set([...tags.value, by.tag])], modifier: "INCLUDES_ALL" });
  // Having any of several, and this one too, can't be asked for. It's better to show too many
  return and(rest);
}
