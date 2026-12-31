import { loadScene, loadSprites, type SceneInfo, type SpriteSheet, sceneOf } from "./scenes.ts";
import { graphql } from "./settings.ts";
import type { Player } from "./vr-internals.ts";

/** Flicks closer together than this are shown added up */
const SAME_SKIP_MS = 1500;
const SKIP_MINUTES = 1;

/** What the head controls can do to the video. What's worth telling the viewer is returned */
export class VideoActions {
  private scene?: SceneInfo;
  private asked?: string;
  sprites?: SpriteSheet;
  private skipped = { minutes: 0, at: 0, direction: 1 };

  constructor(readonly player: Player) {}

  /** Loads what's needed about the scene that's playing */
  async prepare(): Promise<void> {
    const video = this.player.el().querySelector("video");
    const id = video ? sceneOf(video) : undefined;
    if (!id || id === this.asked) return;
    this.asked = id;
    this.scene = undefined;
    this.sprites = undefined;
    try {
      const scene = await loadScene(id);
      const sprites = scene && (await loadSprites(scene));
      if (this.asked !== id) return;
      this.scene = scene;
      this.sprites = sprites;
    } catch {
      this.asked = undefined;
    }
  }

  private get queue() {
    return this.player.usingPlugin?.("skipButtons") ? this.player.skipButtons?.() : undefined;
  }
  get hasNext(): boolean {
    return !!this.queue?.onNext;
  }
  get hasPrevious(): boolean {
    return !!this.queue?.onPrevious;
  }
  get hasMarkers(): boolean {
    return !!this.scene?.scene_markers.length;
  }

  next(): void {
    this.queue?.onNext?.();
  }
  previous(): void {
    this.queue?.onPrevious?.();
  }

  togglePlaying(): void {
    if (this.player.paused()) this.player.play()?.catch(() => {});
    else this.player.pause();
  }

  toggleMuted(): void {
    this.player.muted(!this.player.muted());
  }

  seek(seconds: number): void {
    const end = this.player.duration() || Infinity;
    this.player.currentTime(Math.max(0, Math.min(end - 0.5, seconds)));
  }

  /** @param direction 1 for forwards, -1 for back */
  skip(direction: 1 | -1, now: number): string {
    const again = now - this.skipped.at < SAME_SKIP_MS && direction === this.skipped.direction;
    const minutes = (again ? this.skipped.minutes : 0) + SKIP_MINUTES;
    this.skipped = { minutes, at: now, direction };
    this.seek(this.player.currentTime() + direction * SKIP_MINUTES * 60);
    return `${direction > 0 ? "+" : "−"}${minutes} min`;
  }

  nextMarker(): string | undefined {
    const now = this.player.currentTime();
    const later = this.scene?.scene_markers.map(({ seconds }) => seconds).filter((seconds) => seconds > now + 1);
    if (!later?.length) return "No more markers";
    this.seek(Math.min(...later));
    return undefined;
  }

  async addO(): Promise<string> {
    const { id } = this.scene ?? {};
    if (!id) return "Couldn't find the scene";
    try {
      const query = "mutation ($id: ID!) { sceneAddO(id: $id) { count } }";
      const { sceneAddO } = await graphql<{ sceneAddO: { count: number } }>(query, { id });
      return `O count: ${sceneAddO.count}`;
    } catch {
      return "Couldn't add to the O count";
    }
  }
}
