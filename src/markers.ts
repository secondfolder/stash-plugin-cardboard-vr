import type { SceneInfo } from "./scenes.ts";

/** Markers at about the same time, which count as one */
export type MarkerGroup = {
  seconds: number;
  names: string[];
  /** Where the picture of the first one is, which Stash may not have made */
  picture?: string;
};

/** Markers this close to the first of a group are part of it */
const TOGETHER = 2;
/** Jumping isn't exact, so this much before a marker is at it */
const INEXACT = 0.5;
/** For so long after a marker, the previous one is the one before it, rather than itself */
const JUST_AFTER = 3;

export function groupMarkers(markers: SceneInfo["scene_markers"]): MarkerGroup[] {
  const groups: MarkerGroup[] = [];
  for (const { seconds, title, primary_tag: tag, screenshot } of [...markers].sort((a, b) => a.seconds - b.seconds)) {
    // Stash calls markers without a name by their tag's too
    const name = title || tag?.name || "Marker";
    const last = groups.at(-1);
    if (!last || seconds - last.seconds > TOGETHER)
      groups.push({ seconds, names: [name], ...(screenshot && { picture: screenshot }) });
    else if (!last.names.includes(name)) last.names.push(name);
  }
  return groups;
}

/** @param direction 1 for the next one, -1 for the previous */
export function markerFrom(groups: readonly MarkerGroup[], now: number, direction: 1 | -1): MarkerGroup | undefined {
  if (direction === 1) return groups.find(({ seconds }) => seconds > now + INEXACT);
  const passed = groups.filter(({ seconds }) => seconds <= now + INEXACT);
  const last = passed.at(-1);
  return last && now - last.seconds < JUST_AFTER ? passed.at(-2) : last;
}

/** The one closest to a time, if it's within so many seconds of it */
export function markerNear(groups: readonly MarkerGroup[], time: number, within: number): MarkerGroup | undefined {
  const away = ({ seconds }: MarkerGroup) => Math.abs(seconds - time);
  const nearest = groups.reduce<MarkerGroup | undefined>((a, b) => (a && away(a) <= away(b) ? a : b), undefined);
  return nearest && away(nearest) <= within ? nearest : undefined;
}
