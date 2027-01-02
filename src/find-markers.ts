import { type Order, tagged } from "./find-scenes.ts";
import { graphql } from "./settings.ts";

/** One of Stash's markers, as a part of its scene to play */
export type Clip = {
  id: string;
  scene: string;
  title: string;
  sceneTitle: string;
  /** In seconds */
  from: number;
  to: number;
  /** Where its own picture is, which Stash may not have made, and its scene's cover */
  picture?: string;
  cover?: string;
  /** Whether it's in a VR video */
  vr: boolean;
};

/** Which markers to find, as Stash's API has it, in an order that stays the same from page to page */
export type MarkerSearch = { filter: Omit<Order, "page">; markers: object; vrTag?: string };

/** What Stash plays of a marker with no end, unless that's been changed in its settings */
const USUAL_LENGTH = 20;

/** In a query of its own, as older versions of Stash have no such setting and refuse one that asks for it */
async function usualLength(): Promise<number> {
  type Setting = { configuration: { general: { defaultMarkerPreviewDuration?: number } } };
  try {
    const query = "{ configuration { general { defaultMarkerPreviewDuration } } }";
    const { general } = (await graphql<Setting>(query)).configuration;
    return general.defaultMarkerPreviewDuration || USUAL_LENGTH;
  } catch {
    return USUAL_LENGTH;
  }
}

type Marker = {
  id: string;
  title: string;
  seconds: number;
  end_seconds?: number | null;
  primary_tag?: { name: string };
  screenshot?: string;
  scene: {
    id: string;
    title?: string;
    files: { basename: string; duration: number }[];
    paths: { screenshot?: string };
    tags: { id: string }[];
  };
};
const FIELDS = `count scene_markers {
  id title seconds end_seconds screenshot primary_tag { name }
  scene { id title files { basename duration } paths { screenshot } tags { id } }
}`;

function clipOf(marker: Marker, length: number, vrTag: string | undefined): Clip {
  const { id, title, seconds: from, end_seconds: end, primary_tag: tag, screenshot, scene } = marker;
  const [file] = scene.files;
  const to = end && end > from ? end : from + length;
  return {
    id,
    scene: scene.id,
    title: title || tag?.name || "Marker",
    sceneTitle: scene.title || file?.basename || "Untitled",
    from,
    to: file?.duration ? Math.min(to, file.duration) : to,
    picture: screenshot,
    cover: scene.paths.screenshot,
    vr: scene.tags.some((each) => each.id === vrTag),
  };
}

type Found = { findSceneMarkers: { count: number; scene_markers: Marker[] } };

/** @param page From 1 */
export async function findMarkers(search: MarkerSearch, page: number): Promise<{ count: number; clips: Clip[] }> {
  const query = `query ($filter: FindFilterType, $markers: SceneMarkerFilterType) {
    findSceneMarkers(filter: $filter, scene_marker_filter: $markers) { ${FIELDS} }
  }`;
  const { filter, markers, vrTag } = search;
  const asked = graphql<Found>(query, { filter: { ...filter, page }, markers });
  const [{ findSceneMarkers: found }, length] = await Promise.all([asked, usualLength()]);
  return { count: found.count, clips: found.scene_markers.map((marker) => clipOf(marker, length, vrTag)) };
}

/** Undefined if there's none with that number, or nothing of its scene to play */
export async function findMarker(id: string): Promise<Clip | undefined> {
  const query = `query ($ids: [ID!]) { findSceneMarkers(ids: $ids) { ${FIELDS} } }`;
  const asked = graphql<Found>(query, { ids: [id] }).catch((error: Error) => {
    // It's an error to Stash if it isn't there
    if (/not found/i.test(error.message)) return undefined;
    throw error;
  });
  const [found, length] = await Promise.all([asked, usualLength()]);
  const marker = found?.findSceneMarkers.scene_markers[0];
  return marker?.scene.files.length ? clipOf(marker, length, undefined) : undefined;
}

/**
 * Narrows down markers by what their scenes are, and leaves out any with no video. Stash looks for the scenes separately,
 * so it can't mix up two rules about tags as it can with scenes themselves
 */
export const inScenes = (markers: object, rest: object, by?: { tag: string; has: boolean }): object => ({
  ...markers,
  scene_filter: {
    file_count: { value: 0, modifier: "GREATER_THAN" },
    ...(by && { tags: tagged(by.tag, by.has ? "INCLUDES" : "EXCLUDES") }),
    ...rest,
  },
});
