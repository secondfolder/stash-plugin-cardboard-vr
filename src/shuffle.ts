import type { ClipList } from "./clips.ts";
import { findMarker, findMarkers, inScenes } from "./find-markers.ts";
import { findScenes, findVrTag, randomly, tagged } from "./find-scenes.ts";
import { startAt } from "./scene-links.ts";
import { graphql } from "./settings.ts";

/** A scene can be there without a video */
const HAS_VIDEO = { value: 0, modifier: "GREATER_THAN" };

/** Stash writes its filters in addresses as JSON, with brackets in place of braces */
const inAddress = (filter: object) => JSON.stringify(filter).replaceAll("{", "(").replaceAll("}", ")");

/** A link to a scene, with a queue of all those with a tag. Stash loads more of the queue as it's got to */
export function shuffledLink(scene: string, tag: string, order: string): string {
  const queue = new URLSearchParams({ qsort: order, qfp: "1", continue: "true" });
  // The same as the filters below, as Stash's pages have them. The label is only for showing, which isn't done with these
  const { modifier, depth } = tagged(tag);
  const value = { items: [{ id: tag, label: "VR" }], excluded: [], depth };
  queue.append("qfc", inAddress({ type: "tags", modifier, value }));
  queue.append("qfc", inAddress({ type: "file_count", ...HAS_VIDEO, value: { value: HAS_VIDEO.value } }));
  return `/scenes/${scene}?${queue}`;
}

/** How many others follow a video that was asked for. Stash can't shuffle a filter with a given one first */
const FOLLOWING = 100;

export type Shuffled =
  /** With the markers to play, if it's those */
  | { link: string; clips?: ClipList }
  | { problem: "no-tag" | "not-found" | "marker-not-found" | "no-markers" }
  | { problem: "no-videos"; tag: string };

/** Puts all the VR videos in a random order. The link is to the first */
export async function shuffleVr(): Promise<Shuffled> {
  const tag = await findVrTag();
  if (!tag) return { problem: "no-tag" };
  const order = randomly();
  const { scenes } = await findScenes<{ id: string }>(
    "id",
    { page: 1, per_page: 1, sort: order, direction: "ASC" },
    { tags: tagged(tag.id), file_count: HAS_VIDEO },
  );
  const [first] = scenes;
  return first ? { link: shuffledLink(first.id, tag.id, order) } : { problem: "no-videos", tag: tag.name };
}

/** One video, with the VR ones after it in a random order. An address with a queue of its own keeps that */
export async function startWith(scene: string, search = ""): Promise<Shuffled> {
  type Scene = { files: unknown[] };
  const query = "query ($id: ID!) { findScene(id: $id) { files { id } } }";
  const { findScene } = await graphql<{ findScene?: Scene | null }>(query, { id: scene });
  if (!findScene?.files.length) return { problem: "not-found" };
  const params = new URLSearchParams(search);
  const hasQueue = [...params.keys()].some((name) => /^q(s|sort|sortd|fp|fc|fq)$/.test(name));
  const tag = hasQueue ? undefined : await findVrTag();
  if (tag) {
    const { scenes } = await findScenes<{ id: string }>(
      "id",
      { page: 1, per_page: FOLLOWING, sort: randomly(), direction: "ASC" },
      { tags: tagged(tag.id), file_count: HAS_VIDEO },
    );
    const others = scenes.map(({ id }) => id).filter((id) => id !== scene);
    for (const id of [scene, ...others]) params.append("qs", id);
    params.set("continue", "true");
  }
  return { link: `/scenes/${scene}${params.size ? `?${params}` : ""}` };
}

const MARKERS_AT_ONCE = 40;

/**
 * The markers in VR videos, in a random order
 *
 * @param first One to start with, which can be in any video
 */
export async function shuffleMarkers(first?: string): Promise<Shuffled> {
  const [chosen, tag] = await Promise.all([first ? findMarker(first) : undefined, findVrTag()]);
  if (first && !chosen) return { problem: "marker-not-found" };
  if (!tag && !chosen) return { problem: "no-tag" };
  const clips = chosen ? [chosen] : [];
  let next: ClipList["next"];
  if (tag) {
    const filter = { per_page: MARKERS_AT_ONCE, sort: randomly(), direction: "ASC" } as const;
    const search = { filter, markers: inScenes({}, {}, { tag: tag.id, has: true }), vrTag: tag.id };
    const found = await findMarkers(search, 1);
    clips.push(...found.clips.filter(({ id }) => id !== first));
    if (found.count > MARKERS_AT_ONCE) next = { search, page: 2 };
  }
  const [start] = clips;
  if (!start) return { problem: "no-markers" };
  return { link: `/scenes/${start.scene}?t=${startAt(start.from)}`, clips: { clips, at: 0, next } };
}
