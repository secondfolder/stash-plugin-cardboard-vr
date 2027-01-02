import { doNothing } from "./do-nothing.ts";
import { KeepingUp } from "./keeping-up.ts";
import {
  isConverted,
  isOriginal,
  lighterStream,
  managedWith,
  type Quality,
  qualitiesOf,
  sizeIn,
  sizeOf,
  slowerServerStream,
} from "./lighter-stream.ts";
import { groupMarkers, type MarkerGroup, markerFrom } from "./markers.ts";
import { play } from "./play.ts";
import { Queue } from "./queue.ts";
import { type RatingSystem, ratingWords, USUAL_SYSTEM } from "./rating.ts";
import {
  loadRatingSystem,
  loadScene,
  loadSprites,
  saveRating,
  type SceneInfo,
  type SpriteSheet,
  sceneOf,
} from "./scenes.ts";
import { serverSpeed } from "./server-speed.ts";
import { graphql } from "./settings.ts";
import type { Player, Stream } from "./vr-internals.ts";

/** Flicks closer together than this are shown added up */
const SAME_SKIP_MS = 1500;
const SKIP_MINUTES = 1;

/** What there is to do about a server that can't convert the video as fast as it plays */
export type TooSlow = "lower the quality" | "play the original" | "nothing";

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
  ratingSystem: RatingSystem = USUAL_SYSTEM;
  private changingRating = false;
  /** Whether the viewer has gone to another part of the video, which is then where it stays */
  hasMoved = false;
  private skipped = { minutes: 0, at: 0, direction: 1 };

  /** Which of Stash's streams this changed to, as the viewer may also have chosen one */
  private changedTo?: Stream;
  /** Whether it was the viewer who chose the quality from the menu, which is then only changed if they ask */
  hasChosen = false;
  private readonly keepingUp = new KeepingUp();
  /** Set while the server can't convert the video as fast as it plays */
  tooSlow?: TooSlow;

  constructor(readonly player: Player) {
    player.on?.("seeking", () => {
      this.keepingUp.startAfresh();
      this.tooSlow = undefined;
    });
  }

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
    this.hasChosen = false;
    loadRatingSystem().then(
      (system) => {
        this.ratingSystem = system;
      },
      // Then it's whole stars, as it is for most
      doNothing,
    );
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
    const original = this.isConverted && this.streams.find(isOriginal);
    if (original) return this.changeStream(original, 0);
    this.video?.load();
    play(this.player);
  }

  private get streams(): readonly Stream[] {
    return (this.player.usingPlugin?.("sourceSelector") && this.player.sourceSelector?.().sources) || [];
  }
  /** Whether it's being converted by Stash as it plays */
  get isConverted(): boolean {
    const { src } = this.player.currentSource?.() ?? {};
    return !!src && isConverted({ src });
  }
  /** What could be played instead, if the browser's slow to get to part of the video */
  get lighter(): ReturnType<typeof lighterStream> {
    return this.isConverted ? undefined : lighterStream(this.streams, this.file, serverSpeed.managed);
  }
  private get file(): SceneInfo["files"][number] | undefined {
    return this.scene?.files[0];
  }

  get qualities(): Quality[] {
    return qualitiesOf(this.streams, this.player.currentSource?.().src);
  }
  /** What the original is, such as "3840 × 1920", if that's known */
  get originalSize(): string | undefined {
    return this.file && `${this.file.width} × ${this.file.height}`;
  }

  /** Goes on from the same place in one of `qualities` */
  chooseQuality(src: string): void {
    const quality = this.qualities.find(({ stream }) => stream.src === src);
    if (!quality || quality.isNow) return;
    this.hasMoved = true;
    this.hasChosen = true;
    this.changeStream(quality.stream, this.player.currentTime());
    this.changedTo = undefined;
  }

  /**
   * Goes on from the same place, with Stash converting the video. The browser then has nothing to look for in it
   *
   * @returns The size it's converted to, if that's known
   */
  keepPlace(): string | undefined {
    const { lighter } = this;
    this.hasMoved = true;
    if (!lighter) return undefined;
    this.changeStream(lighter.stream, this.player.currentTime());
    return sizeOf(lighter.stream, this.file);
  }

  /**
   * Call for every frame. Lowers the quality again if the server can't keep up with converting it. If it's the viewer
   * who chose the quality, that's left to them
   *
   * @returns Whether it did, and the new size if that's known
   */
  keepUp(now: number): { size?: string } | undefined {
    const { player, video, changedTo, file } = this;
    const src = player.currentSource?.().src;
    if (!video || !src || !isConverted({ src })) {
      this.tooSlow = undefined;
      return undefined;
    }
    const isSame = (one: Stream) => sizeIn(one.src) === sizeIn(src);
    const isOurs = !!changedTo && isSame(changedTo);
    const { buffered, currentTime: time } = video;
    const found = this.keepingUp.frame(
      {
        ...{ src, time },
        loaded: buffered.length ? buffered.end(buffered.length - 1) : 0,
        rate: video.paused || video.ended || video.seeking ? 0 : video.playbackRate,
      },
      now,
    );
    if (!found) return undefined;
    this.tooSlow = undefined;
    if (!found.isSlow) return undefined;
    const stream = isOurs ? changedTo : this.streams.find(isSame);
    const slower = stream && slowerServerStream(this.streams, file, stream, found.speed);
    if (isOurs && file) serverSpeed.remember(managedWith(changedTo, file, found.speed));
    if (isOurs && slower) {
      this.changeStream(slower, player.currentTime());
      return { size: sizeOf(slower, file) };
    }
    if (slower) this.tooSlow = "lower the quality";
    else this.tooSlow = this.streams.some(isOriginal) ? "play the original" : "nothing";
    return undefined;
  }

  /**
   * Stash's own menu would have it converted from the start, and only then from the right place. So this goes there
   * before any of that's loaded
   */
  private changeStream(stream: Stream, time: number): void {
    const { player } = this;
    this.changedTo = stream;
    this.tooSlow = undefined;
    const selector = player.sourceSelector?.();
    if (selector?.sources) selector.selectedIndex = selector.sources.indexOf(stream);
    selector?.menu?.setSelectedSource?.(stream);
    // Streams with no offset can't go anywhere until it's known how long they are
    player.one(stream.offset ? "loadstart" : "loadedmetadata", () => {
      if (time) player.currentTime(time);
      play(player);
    });
    // Stash's player changes its address
    player.src?.({ ...stream });
    if (!stream.offset) play(player);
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

  /** From 0 to 100. Undefined if it hasn't one */
  get rating(): number | undefined {
    return this.scene?.rating100 ?? undefined;
  }

  /** @param rating Undefined to have none */
  async rate(rating: number | undefined): Promise<string | undefined> {
    const { scene } = this;
    if (!scene) return "Couldn't find the scene";
    if (this.changingRating) return undefined;
    this.changingRating = true;
    try {
      await saveRating(scene.id, rating);
      scene.rating100 = rating;
      return rating === undefined ? "Rating removed" : `Rated ${ratingWords(rating, this.ratingSystem)}`;
    } catch {
      return "Couldn't change the rating";
    } finally {
      this.changingRating = false;
    }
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
