import { graphql } from "./settings.ts";

type Tag = { id: string; name: string };

/** The tag that Stash goes by for showing its VR button, from its settings */
export async function findVrTag(): Promise<Tag | undefined> {
  type Setting = { configuration: { ui?: { vrTag?: string } } };
  const name = (await graphql<Setting>("{ configuration { ui } }")).configuration.ui?.vrTag;
  if (!name) return undefined;
  const query = `query ($name: String!) {
    findTags(tag_filter: { name: { value: $name, modifier: EQUALS } }) { tags { id name } }
  }`;
  const { tags } = (await graphql<{ findTags: { tags: Tag[] } }>(query, { name })).findTags;
  return tags.find((tag) => tag.name === name);
}

/** A random order, which Stash gives the same way each time it's asked for */
export const randomly = () => `random_${10_000_000 + Math.floor(Math.random() * 89_999_999)}`;

/** Only the scenes that have a tag, or only those that don't */
export const tagged = (tag: string, modifier: "INCLUDES" | "EXCLUDES" = "INCLUDES") => ({
  value: [tag],
  modifier,
  depth: 0,
});

export type Order = { q?: string; page: number; per_page: number; sort: string; direction: "ASC" | "DESC" };

/** @param fields What to get of each scene, as GraphQL has it */
export async function findScenes<Scene>(
  fields: string,
  filter: Order,
  scenes: object,
): Promise<{ count: number; scenes: Scene[] }> {
  const query = `query ($filter: FindFilterType, $scenes: SceneFilterType) {
    findScenes(filter: $filter, scene_filter: $scenes) { count scenes { ${fields} } }
  }`;
  return (await graphql<{ findScenes: { count: number; scenes: Scene[] } }>(query, { filter, scenes })).findScenes;
}
