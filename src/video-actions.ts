import { groupMarkers, type MarkerGroup, markerFrom } from "./markers.ts";
import { play } from "./play.ts";
import { Queue } from "./queue.ts";
import { loadScene, loadSprites, type SceneInfo, type SpriteSheet, sceneOf } from "./scenes.ts";
import { graphql } from "./settings.ts";
import type { Player } from "./vr-internals.ts";

/** Flicks closer together than this are shown added up */
const SAME_SKIP_MS = 1500;
const SKIP_MINUTES = 1;

/** What the head controls can do to the video. What's worth telling the viewer is returned */
export class VideoActions {
  readonly queue = new Queue();
  private scene?: SceneInfo;
  private asked?: string;
  sprites?: SpriteSheet;
  markers: readonly MarkerGroup[] = [];
  /** Whether this has added to the scene's O count, so that it can be taken back */
  addedO = false;
  private changingO = false;
  /** Whether the viewer has gone to another part of the video, which is then where it stays */
  hasMoved = false;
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
    this.markers = [];
    this.addedO = false;
    try {
      const scene = await loadScene(id);
      if (this.asked !== id) return;
      // Not after the sprites, which take longer
      this.scene = scene;
      this.markers = groupMarkers(scene?.scene_markers ?? []);
      const sprites = scene && (await loadSprites(scene));
      if (this.asked !== id) return;
      this.sprites = sprites;
    } catch {
      // Unless it's another video's turn by now
      if (this.asked === id) this.asked = undefined;
    }
  }

  private get skipButtons() {
    return this.player.usingPlugin?.("skipButtons") ? this.player.skipButtons?.() : undefined;
  }
  /** The scene that's playing, if it's one of Stash's */
  get sceneId(): string | undefined {
    return this.asked;
  }
  get video(): HTMLVideoElement | null {
    return this.player.el().querySelector("video");
  }
  /** Stash always has something for its button to do, even if that's nothing. So this goes by the queue */
  get hasNext(): boolean {
    return !!this.skipButtons?.onNext && this.queue.goesOn(1, performance.now());
  }
  get hasPrevious(): boolean {
    return !!this.skipButtons?.onPrevious && this.queue.goesOn(-1, performance.now());
  }
  /** As Stash shows it: the file's name if it has none */
  get title(): string | undefined {
    return this.scene?.title || this.scene?.files[0]?.basename;
  }
  get hasMarkers(): boolean {
    return this.markers.length > 0;
  }
  /** @param direction 1 for the next one, -1 for the previous */
  hasMarker(direction: 1 | -1): boolean {
    return !!markerFrom(this.markers, this.player.currentTime(), direction);
  }

  next(): void {
    this.skipButtons?.onNext?.();
  }
  previous(): void {
    this.skipButtons?.onPrevious?.();
  }

  togglePlaying(): void {
    if (this.player.paused()) play(this.player);
    else this.player.pause();
  }

  /** By loading it again, as going back to the start can have to wait for what it's stuck on. See docs/vr-internals.md */
  playFromStart(): void {
    this.hasMoved = true;
    this.video?.load();
    play(this.player);
  }

  toggleMuted(): void {
    this.player.muted(!this.player.muted());
  }

  seek(seconds: number): void {
    this.hasMoved = true;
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

  /** @returns What's there */
  toMarker(direction: 1 | -1): string | undefined {
    const marker = markerFrom(this.markers, this.player.currentTime(), direction);
    if (!marker) return undefined;
    this.seek(marker.seconds);
    return marker.names.join(", ");
  }

  /** Adds to the O count, or takes back what this added. Without a time, Stash takes the latest away */
  async toggleO(): Promise<string | undefined> {
    const { id } = this.scene ?? {};
    if (!id) return "Couldn't find the scene";
    if (this.changingO) return undefined;
    this.changingO = true;
    const change = this.addedO ? "sceneDeleteO" : "sceneAddO";
    try {
      const result = await graphql<Record<string, { count: number }>>(
        `mutation ($id: ID!) { ${change}(id: $id) { count } }`,
        { id },
      );
      if (this.scene?.id === id) this.addedO = change === "sceneAddO";
      return `O count: ${result[change]?.count}`;
    } catch {
      return "Couldn't change the O count";
    } finally {
      this.changingO = false;
    }
  }
}
