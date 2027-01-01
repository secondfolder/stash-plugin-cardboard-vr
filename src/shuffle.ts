import { findScenes, findVrTag, randomly, tagged } from "./find-scenes.ts";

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

export type Shuffled = { link: string } | { problem: "no-tag" } | { problem: "no-videos"; tag: string };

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
