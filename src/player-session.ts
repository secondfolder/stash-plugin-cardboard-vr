import { isTagged } from "./all-videos.ts";
import { clips } from "./clips.ts";
import { fillScreen, giveDisplay } from "./android.ts";
import { KindDetector } from "./detect-kind.ts";
import type { Guess } from "./guess-kind.ts";
import { hasMotion, picturePercent, readyDisplay, setPicturePercent } from "./display.ts";
import { doNothing } from "./do-nothing.ts";
import { HeadControls } from "./head-controls.ts";
import { HeadTracker } from "./head-tracking.ts";
import { askForMotion, motionMessage, NO_MOTION } from "./motion-permission.ts";
import { MouseHead } from "./mouse-head.ts";
import {
  coverScreen,
  fillWindowOnce,
  keepScreenOn,
  leaveOnEscape,
  mayKeepScreenOn,
  releaseWindow,
  showMessage,
  showOnlyVideo,
} from "./page-chrome.ts";
import { oneEye, phone, posing } from "./platform.ts";
import type { Quaternion } from "./quaternion.ts";
import { addGetInverse, keepColours, showVideoNotPoster } from "./render-fixes.ts";
import { labelOf, LENSES_MM } from "./menu.ts";
import { throughOneEye } from "./one-eye.ts";
import { throughLens } from "./optics.ts";
import { play } from "./play.ts";
import { type Resume, stayAt, takeResume, tapMessage } from "./resume.ts";
import { sceneOf } from "./scenes.ts";
import { ScreenTaps } from "./screen-taps.ts";
import { loadSettings, setLensDistance, settings } from "./settings.ts";
import { BIGGEST_SIZE, edgesOf, makeShape, SMALLEST_SIZE } from "./shapes.ts";
import { storage } from "./storage.ts";
import { TurnedPicture } from "./turned-picture.ts";
import { VideoActions } from "./video-actions.ts";
import {
  type Controls,
  type Display,
  headOrientation,
  type Player,
  presentedCanvas,
  type Vr,
  warnOnce,
} from "./vr-internals.ts";
import { applyViewer, chooseHeadset, headset } from "./viewers.ts";
import { zoomedAngle, zoomLibraryShape, type ZoomRange, zoomRange, zoomStep } from "./zoom.ts";
import { VrButton } from "./vr-button.ts";
import { partsOf, type Screening } from "./vr-kind.ts";

type State = "idle" | "presenting" | "restarting";

const READY_TIMEOUT_MS = 5000;
/** How long the phone takes to be put where it'll stay, after entering and after being turned sideways */
const SETTLE_AFTER_ENTERING_MS = 1200;
const SETTLE_AFTER_TURNING_MS = 900;
/** Long enough for there to have been some motion, if there's going to be any */
const MOTION_WITHIN_MS = 4000;

const VR_CHOICE = ".vjs-vr-selector .vjs-menu-item:not(:last-child)";
/** What the library has of its own, by its names. For anything else its 360° sphere is made into another shape */
const PROJECTIONS: Partial<Record<Screening, string>> = {
  "180 LR": "180_LR",
  "360 TB": "360_TB",
  "360 Mono": "360",
};
const projectionOf = (as: Screening): string => PROJECTIONS[as] ?? "360";
/** How long to spend on working out the kind of VR before starting. The rest is done in Cardboard mode */
const GUESS_WITHIN_MS = 200;
/** The video stutters as it changes, so there's longer to read what it changed to */
const CHANGED_EXTRA_MS = 2000;
const DRIFT_KEY = "cardboard-vr-drift";
const SCREEN_SIZE_KEY = "cardboard-vr-screen-size";
const ZOOM_KEY = "cardboard-vr-zoom";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Looks after one player's Cardboard mode, from when the player is found until it's disposed.
 *
 * Some ways out of Cardboard mode fire no event, and the display outlives the player and its canvas. So events only say
 * when to look: `look()` works out what's going on from the display and the player themselves.
 */
export class PlayerSession {
  state: State = "idle";
  private display?: Display;
  private disposed = false;
  /** The canvases this player has drawn on, to tell its Cardboard mode from another player's */
  private readonly canvases = new WeakMap<HTMLCanvasElement, string | null>();
  private readonly ourControls = new WeakSet<Controls>();
  private undo: (() => void)[] = [];
  private undoWhenEntering?: () => void;
  private projection?: string;
  /** The scene whose kind of VR was chosen or worked out. Stash keeps the choice for the next one, which may differ */
  private chosenFor?: string;
  private detector?: KindDetector;
  /** Whether what's shown is only a guess so far, as there's more to go by */
  private guessed = false;
  /** Counts up whenever something's chosen, so that whatever was being worked out before then is dropped */
  private choice = 0;
  /** Whether it's the plugin that's choosing */
  private showing = false;
  /** What the sphere's been made into, if it has */
  private shaped?: Screening;
  private edges = edgesOf("Screen", 16 / 9, 1);
  private drifts = storage.get(DRIFT_KEY) === "on";
  /** The scene that the video's centre was last put in front for */
  private centredFor?: string;
  private screenSize = Number(storage.get(SCREEN_SIZE_KEY)) || 1;
  /** How far VR videos are zoomed in, which a 3D one may not go all the way to */
  private vrZoom = Number(storage.get(ZOOM_KEY)) || 1;
  /** What the viewer said each scene is, from the menu in Cardboard mode */
  private readonly picked = new Map<string, Screening>();
  /** How many times the VR player has started */
  private starts = 0;
  private readonly headControls: HeadControls;
  private readonly actions: VideoActions;
  private entering = false;
  /** Whether it's been playing since it was last asked to */
  private hasBegun = false;
  private readonly turned = new TurnedPicture(
    () => this.recentreIn(SETTLE_AFTER_TURNING_MS),
    () => this.exit(),
  );
  private readonly taps = new ScreenTaps(
    (canvas, x, y) => this.turned.inPicture(canvas, x, y),
    (at) => {
      const info = this.display?.deviceInfo_;
      const facing = oneEye ? throughOneEye(info, at) : throughLens(info, at.x / at.width, at.y / at.height);
      // Failing that, whatever's being looked at
      if (!facing) return this.headControls.tap([0, 0, 0, 1]);
      this.headControls.tap(facing, oneEye || at.x < at.width / 2 ? -1 : 1);
    },
  );
  private recentring?: ReturnType<typeof setTimeout>;
  private tracker = new HeadTracker();
  private readonly mouse = posing ? new MouseHead() : undefined;
  /** What was being watched before the page was reloaded, until this has gone on with it */
  private unfinished = takeResume();
  /** Whether the video has been put in front of the viewer since entering */
  private centred = false;

  constructor(
    private readonly player: Player,
    private readonly vr: Vr,
  ) {
    fillWindowOnce(player);
    this.projection = vr.currentProjection_;

    const init = vr.init;
    vr.init = () => {
      this.starts++;
      init.call(vr);
      // Says nothing when the projection is "Off"
      this.look();
    };
    vr.on("initialized", () => this.started());
    this.actions = new VideoActions(player);
    this.headControls = new HeadControls(this.actions, {
      screening: () => this.screening(),
      detected: () => this.detected(),
      show: (as) => {
        const scene = this.scene();
        if (scene) this.picked.set(scene, as);
        this.chosenByViewer();
        this.show(as);
      },
      zoomBy: (step) => this.zoomBy(step),
      zoom: () => ({ now: this.zoom, ...this.zoomRange }),
      hold: (head) => {
        // What the viewer chooses counts for more than where they happened to be facing
        clearTimeout(this.recentring);
        this.tracker.hold(head);
      },
      letGo: (head) => this.tracker.letGo(head),
      cancelHold: () => this.tracker.cancelHold(),
      base: () => this.tracker.base,
      drifts: () => this.drifts,
      drifting: () => this.tracker.drifting,
      toggleDrift: () => {
        this.drifts = !this.drifts;
        storage.set(DRIFT_KEY, this.drifts ? "on" : "off");
      },
      fit: () => ({ lensesMm: this.lensesMm(), picturePercent: picturePercent(), headset: headset() }),
      moveLenses: (by) => this.moveLenses(by),
      changeHeadset: () => this.changeHeadset(),
      resizePicture: (by) => {
        if (this.display) setPicturePercent(this.display, by === "normal" ? 100 : picturePercent() + by);
      },
      exit: () => this.exit(),
    });
    player.on("loadstart", () => {
      const scene = this.scene();
      if (scene !== this.centredFor) this.tracker.startAfresh();
      this.centredFor = scene;
      this.detect();
      // The player can be there before it has its video. In Chrome on Android, this may be all there is to go by
      if (this.unfinished && this.scene()) void this.resume();
      // Or it would never load in Chrome on Android, and then there'd be nothing to show
      if (this.state !== "idle" && this.scene() !== this.chosenFor && player.paused()) play(player);
    });
    player.on("loadedmetadata", () => {
      this.look();
      if (this.unfinished) void this.resume();
      else void this.showNextVideo();
    });
    player.on("playing", () => {
      this.hasBegun = true;
    });
    for (const event of ["pause", "loadstart"]) {
      player.on(event, () => {
        this.hasBegun = false;
      });
    }
    player.on("timeupdate", () => {
      if (!player.paused()) showVideoNotPoster(vr);
    });
    window.addEventListener("vrdisplaypresentchange", this.look);
    // Before the player acts on the tap, so that it's this tap that asks
    for (const type of ["touchend", "click"]) player.el().addEventListener(type, this.tapped, { capture: true });
    player.on("dispose", () => {
      this.disposed = true;
      // Leaving Cardboard mode in the middle of this makes the player's Cardboard button throw
      queueMicrotask(() => this.dispose());
    });

    new VrButton(player.el(), () => void this.enterFromTap());

    this.detect();
    void loadSettings();
    if (vr.initialized_) this.started();
    else void this.useDisplay();
    // Chrome on Android loads nothing of a video until it's played, so there may be nothing to wait for
    if (this.unfinished && this.scene()) void this.resume();
  }

  /** What there is to go on with if the page is reloaded */
  toResume(): Resume | undefined {
    const scene = this.scene();
    if (!scene || this.disposed || !this.player.hasStarted?.()) return undefined;
    const { player } = this;
    const as = this.state === "idle" ? undefined : this.screening();
    const { left } = clips;
    return { scene, time: player.currentTime(), paused: player.paused(), muted: player.muted(), as, clips: left };
  }

  /** Goes on where the last page left off */
  private async resume(): Promise<void> {
    const { unfinished: left, player } = this;
    this.unfinished = undefined;
    if (!left || this.scene() !== left.scene) return;
    clips.restore(left.clips);
    player.muted(left.muted);
    player.currentTime(left.time);
    if (left.as === "unknown") {
      void this.showAsGuessed().then((shown) => (shown ? this.enter() : undefined));
    } else if (left.as) {
      this.picked.set(left.scene, left.as);
      this.chosenByViewer();
      this.show(left.as);
      void this.enter();
    }
    // There's been no tap in this page, and without one it may only play with no sound
    let silenced = false;
    try {
      await player.play();
    } catch {
      silenced = !left.muted;
      player.muted(true);
      await player.play()?.catch(doNothing);
    }
    const isWanted = () => !this.disposed && !this.actions.hasMoved && this.scene() === left.scene;
    void stayAt(player, left.time, isWanted);
    if (left.paused) player.pause();
    const access = left.as ? await askForMotion() : "granted";
    const sleeps = !!left.as && !(await mayKeepScreenOn());
    this.untilTapped({ silenced, still: access === "refused", sleeps });
  }

  /** What the browser only allows from a tap, and the last page had */
  private untilTapped({ silenced, still, sleeps }: Record<"silenced" | "still" | "sleeps", boolean>): void {
    if (this.disposed || !(silenced || still || sleeps)) return;
    const { player } = this;
    let waiting = true;
    let { status: words } = this.headControls;
    let owed = silenced;
    const say = (next: string | undefined) => {
      if (this.headControls.status === words) this.headControls.status = next;
      words = next;
    };
    const update = () => {
      if (!waiting || this.disposed) return;
      // Once the viewer's unmuted it themselves, whether it's muted is up to them
      if (!player.muted()) owed = false;
      say(tapMessage({ silenced: owed && player.volume() > 0, still, sleeps }));
    };
    update();
    player.on("volumechange", update);
    // Keeping it on asks again by itself after a tap
    const tapped = () => {
      window.removeEventListener("touchend", tapped, { capture: true });
      waiting = false;
      say(undefined);
      if (this.disposed) return;
      if (owed) player.muted(false);
      if (still) this.askForMotion();
    };
    window.addEventListener("touchend", tapped, { capture: true });
  }

  private readonly tapped = (event: Event): void => {
    const target = event.target instanceof Element ? event.target : undefined;
    // Opening the menu, or choosing from it
    if (target?.closest(".vjs-vr-selector")) void loadSettings();
    // Whatever's chosen there isn't a big screen
    if (event.type === "click" && target?.closest(VR_CHOICE)) {
      this.shaped = undefined;
      if (!this.showing) this.chosenByViewer();
    }
    if (target?.closest(VR_CHOICE)) this.askForMotion();
  };

  /** Only works during a tap */
  private askForMotion(): void {
    void askForMotion().then((access) => {
      const message = motionMessage(access);
      if (message) showMessage(message);
    });
  }

  /** Whether there's a video yet for a tap to start */
  canStart(): boolean {
    return !this.disposed && this.scene() !== undefined;
  }

  /** Call from a tap. Unlike the VR button, it also goes on with a video that's been paused */
  startFromTap(): Promise<void> {
    if (this.player.hasStarted?.() && this.player.paused()) play(this.player);
    return this.enterFromTap();
  }

  /** Once it's begun, as what asked for it to play is otherwise told that failed. So this may have to be called again */
  pause(): void {
    if (!this.disposed && !this.player.paused() && this.hasBegun) this.player.pause();
  }

  /** Goes into Cardboard mode in one tap. Shows the video as its most likely kind, and then makes sure of it */
  async enterFromTap(): Promise<void> {
    this.askForMotion();
    void mayKeepScreenOn();
    const video = this.video();
    if (!video || this.entering) return;
    if (this.isOn() && this.chosenFor === sceneOf(video) && !this.guessed) return this.enter();
    // Now, while it's still the viewer's tap. It may also be needed for there to be a picture to look at
    this.startPlaying();
    if (await this.showAsGuessed()) await this.enter();
  }

  /** @returns Whether it did, rather than something else being chosen meanwhile */
  private async showAsGuessed(): Promise<boolean> {
    this.choice++;
    const { choice } = this;
    const scene = this.scene();
    const picked = this.picked.get(scene ?? "");
    const detector = this.detect();
    const kind = picked ?? (await detector?.guessWithin(GUESS_WITHIN_MS))?.screening;
    // A video that hasn't started may not have had its address yet
    if (!kind || this.disposed || this.choice !== choice || (scene && this.scene() !== scene)) return false;
    this.show(kind);
    this.guessed = !picked;
    if (!picked && detector) void this.makeSure(detector, kind, choice);
    return true;
  }

  /** Carries on working out the kind of VR once it's being watched, and changes it if the guess was wrong */
  private async makeSure(detector: KindDetector, guess: Screening, choice: number): Promise<void> {
    if (!detector.done) this.headControls.status = "Identifying the video type...";
    const kind = await detector.finish().catch((error) => {
      warnOnce(`Couldn't look at the video: ${error}`);
      return undefined;
    });
    while (this.entering) await wait(20);
    if (this.disposed || this.choice !== choice) return;
    this.headControls.status = undefined;
    // Having left, it's looked at again the next time
    if (!this.isInCardboardMode()) return;
    this.guessed = false;
    if (kind && !kind.unsure) {
      if (kind.screening === guess) return;
      this.show(kind.screening);
      this.headControls.say(`Changed to ${labelOf(kind.screening)}`, performance.now() + CHANGED_EXTRA_MS);
    } else if (hasMotion()) {
      this.headControls.askForKind();
    } else {
      showMessage("Couldn't recognise the video type. Hold the VR button to choose it.");
    }
  }

  /** Whatever was being worked out doesn't matter any more */
  private chosenByViewer(): void {
    this.choice++;
    this.guessed = false;
    this.headControls.status = undefined;
  }

  /** Starts on working out the kind of VR as soon as there's a video, for there to be an answer by the time it's wanted */
  private detect(): KindDetector | undefined {
    const video = this.video();
    if (!video) return undefined;
    const scene = sceneOf(video);
    if (!this.detector || this.detector.scene !== scene) {
      this.detector = new KindDetector(video, () => isTagged(this.player));
    }
    return this.detector;
  }

  /** What the video seems to be and why, even if the viewer's chosen something else. Undefined if it isn't one of Stash's */
  private detected(): Guess | undefined {
    const detector = this.detect();
    if (!detector?.scene) return undefined;
    // So that there's more to say soon, if it was chosen before it'd been looked at
    void detector.finish().catch(doNothing);
    return detector.guess();
  }

  private video(): HTMLVideoElement | null {
    return this.player.el().querySelector("video");
  }

  private scene(): string | undefined {
    const video = this.video();
    return video ? sceneOf(video) : undefined;
  }

  private show(as: Screening): void {
    this.showing = true;
    this.showAs(as);
    this.showing = false;
  }

  private showAs(as: Screening): void {
    const before = this.shaped;
    const { starts } = this;
    // By way of the menu if it's there, so that it shows what was chosen
    const items = [...this.player.el().querySelectorAll<HTMLElement>(".vjs-vr-selector .vjs-menu-item")];
    items.find(({ textContent }) => textContent?.trim().startsWith(as))?.click();
    this.shaped = PROJECTIONS[as] ? undefined : as;
    if (this.starts === starts && (this.chosen() !== projectionOf(as) || before !== this.shaped)) {
      this.vr.setProjection(projectionOf(as));
      this.vr.init();
    }
    this.chosenFor = this.scene();
  }

  private screening(): Screening | undefined {
    if (this.shaped) return this.shaped;
    const chosen = this.chosen();
    return (Object.keys(PROJECTIONS) as Screening[]).find((as) => PROJECTIONS[as] === chosen);
  }

  /** In Cardboard mode, the next video may need showing another way, and there's no button to press to start it */
  private async showNextVideo(): Promise<void> {
    const scene = this.scene();
    if (this.state === "idle" || !scene || scene === this.chosenFor) return;
    this.chosenFor = scene;
    if (this.player.paused()) play(this.player);
    await this.showAsGuessed();
  }

  isInCardboardMode(): boolean {
    return this.state !== "idle" && !this.disposed;
  }

  private get zoomRange(): ZoomRange {
    return this.isFlat() ? { least: SMALLEST_SIZE, most: BIGGEST_SIZE } : zoomRange(this.screening());
  }

  private get zoom(): number {
    const { least, most } = this.zoomRange;
    return Math.max(least, Math.min(most, this.isFlat() ? this.screenSize : this.vrZoom));
  }

  private zoomBy(step: 1 | -1 | "normal"): void {
    const zoom = Number(zoomStep(this.zoom, step, this.zoomRange).toFixed(3));
    if (this.isFlat()) this.screenSize = zoom;
    else this.vrZoom = zoom;
    storage.set(this.isFlat() ? SCREEN_SIZE_KEY : ZOOM_KEY, String(zoom));
    this.putUpVideo();
  }

  /** Puts the video on the shape it's to be shown on, as big as it's to be */
  private putUpVideo(): void {
    const video = this.video();
    const { shaped } = this;
    // On the page there's no menu to change it back with
    const zoom = this.state === "idle" && !this.isFlat() ? 1 : this.zoom;
    if (!shaped && this.isOn()) zoomLibraryShape(this.vr, zoom);
    if (!shaped || !video) return;
    // Before it's loaded there's no telling. The VR player starts again once it has
    const shape = video.videoWidth / video.videoHeight || 16 / 9;
    this.edges = edgesOf(shaped, shape, zoom);
    if (!makeShape(this.vr, shaped, shape, zoom)) {
      warnOnce("The VR library has changed, so this type of video can't be shown.");
    }
  }

  /** The projection, or undefined if VR is off. The library starts with "AUTO", and makes it "NONE" as a video loads */
  private chosen(): string | undefined {
    const projection = this.vr.currentProjection_;
    return projection === "NONE" || projection === "AUTO" ? undefined : projection;
  }

  private isOn(): boolean {
    return this.chosen() !== undefined;
  }

  /** Only a tap can start a video, so this has to come before waiting for anything */
  private startPlaying(): void {
    if (!this.player.hasStarted?.()) play(this.player);
  }

  /** The VR player has started, or started again, with a new canvas */
  private started(): void {
    addGetInverse(this.vr);
    keepColours(this.vr);
    const canvas = this.vr.renderedCanvas;
    if (canvas && !this.canvases.has(canvas)) {
      this.canvases.set(canvas, canvas.getAttribute("style"));
    }
    this.putUpVideo();
    this.headControls.attach(this.vr);
    void this.useDisplay().then(() => this.ready());
    this.look();
  }

  private async useDisplay(): Promise<void> {
    try {
      this.display ??= await readyDisplay();
    } catch (error) {
      warnOnce(`Couldn't find the Cardboard display: ${error}`);
    }
    if (this.display) this.look();
  }

  private readonly look = (): void => {
    this.enterForNewProjection();
    if (this.state === "restarting" || this.disposed) return;
    const shown = presentedCanvas(this.display);
    if (!shown || !this.canvases.has(shown)) return this.left();
    if (shown === this.vr.renderedCanvas && shown.isConnected) return this.entered();
    // Cardboard mode is showing a canvas that's gone. Either there's a new one, or the VR player is off
    if (this.vr.initialized_) void this.restart();
    else this.exit();
  };

  /** Choosing a kind of VR goes straight into Cardboard mode. A new video of the same kind doesn't */
  private enterForNewProjection(): void {
    const projection = this.vr.currentProjection_;
    if (projection === this.projection) return;
    this.projection = projection;
    this.chosenFor = this.scene();
    if (!this.showing && this.isOn()) this.chosenByViewer();
    if (this.isOn() && settings().enterAutomatically) void this.enter();
  }

  private async enter(): Promise<void> {
    if (this.state !== "idle" || this.entering) return;
    this.startPlaying();
    this.entering = true;
    const scene = this.scene();
    const ready = await this.ready();
    this.entering = false;
    // Unless it's been turned off, or there's another video
    if (!ready && this.vr.initialized_ && !this.disposed && (!scene || this.scene() === scene)) this.sayItWontStart();
    if (ready && this.state === "idle" && !presentedCanvas(this.display)) {
      window.dispatchEvent(new Event("vrdisplayactivate"));
    }
  }

  private sayItWontStart(): void {
    const { controls3d, vrDisplay } = this.vr;
    const parts = { "the page's display": this.display, "the player's display": vrDisplay, controls: controls3d };
    const missing = Object.entries(parts).flatMap(([name, part]) => (part ? [] : [name]));
    warnOnce(`Cardboard mode couldn't start, without ${missing.join(", ")}.`);
    showMessage("Couldn't start Cardboard mode. Try again.");
  }

  /** Waits for a VR player that's just started to be able to go into Cardboard mode */
  private async ready(): Promise<boolean> {
    const giveUpAt = Date.now() + READY_TIMEOUT_MS;
    const isReady = () => {
      if (this.display) giveDisplay(this.vr, this.display);
      return !!(this.display && this.vr.vrDisplay && this.vr.controls3d);
    };
    while (!isReady() && this.vr.initialized_ && !this.disposed && Date.now() < giveUpAt) await wait(20);
    return isReady() && !!this.vr.initialized_ && !this.disposed;
  }

  private entered(): void {
    if (this.state === "presenting") return;
    this.state = "presenting";
    if (this.zoom !== 1) this.putUpVideo();
    this.undoWhenEntering?.();
    this.takeOverControls();
    this.setLenses();
    if (!this.undo.length) {
      const stopMouse = this.mouse?.start();
      this.undo = [coverScreen(), keepScreenOn(), showOnlyVideo(), this.recentreAsItSettles(), this.taps.start()];
      if (stopMouse) this.undo.push(stopMouse);
      if (phone === "android") {
        this.undo.push(
          oneEye ? leaveOnEscape(() => this.exit()) : fillScreen(this.player, () => this.exit()),
          this.checkForMotion(),
        );
      }
    }
  }

  /** Android has no question to answer no to, so there's nothing else to tell that there's no motion */
  private checkForMotion(): () => void {
    const timer = setTimeout(() => {
      if (!hasMotion() && window.isSecureContext) showMessage(NO_MOTION);
    }, MOTION_WITHIN_MS);
    return () => clearTimeout(timer);
  }

  private left(): void {
    if (this.state === "idle") return;
    this.state = "idle";
    if (!this.disposed && this.zoom !== 1) this.putUpVideo();
    for (const undo of this.undo.splice(0)) undo();
    this.headControls.stop();
    this.keepCanvasStyle();
    // An ordinary video goes back to being one, once everything else that's leaving is done
    if (this.isFlat()) setTimeout(() => this.turnOffScreen());
  }

  /** Whether it's an ordinary video, on a big screen */
  private isFlat(): boolean {
    return !!this.shaped && partsOf(this.shaped).shape === "Screen";
  }

  private turnOffScreen(): void {
    if (this.disposed || !this.isFlat() || this.state !== "idle") return;
    this.shaped = undefined;
    this.vr.setProjection("NONE");
    this.vr.init();
  }

  private lensesMm(): number {
    return Math.round((this.display?.deviceInfo_?.viewer?.interLensDistance ?? 0.064) * 1000);
  }

  /** From what they are now, whether that's the setting or the headset's own */
  private moveLenses(by: number): void {
    if (!this.display) return;
    const mm = Math.max(LENSES_MM.least, Math.min(LENSES_MM.most, this.lensesMm() + by));
    setLensDistance(mm);
    applyViewer(this.display, mm);
  }

  private changeHeadset(): void {
    chooseHeadset(headset() === "CardboardV1" ? "CardboardV2" : "CardboardV1");
    if (this.display) applyViewer(this.display, settings().lensDistanceMm);
  }

  private setLenses(): void {
    const apply = () => {
      if (this.display) applyViewer(this.display, settings().lensDistanceMm);
    };
    apply();
    const before = settings().lensDistanceMm;
    void loadSettings().then(({ lensDistanceMm }) => {
      if (lensDistanceMm !== before && this.state === "presenting") apply();
    });
  }

  /**
   * In Cardboard mode, points the camera where the head is. The library's controls turn it half as far again, stop short
   * of a 180° video's edges, and ignore the head's tilt.
   */
  private takeOverControls(): void {
    const { controls3d: controls, camera } = this.vr;
    if (!controls || this.ourControls.has(controls)) return;
    this.ourControls.add(controls);
    const update = controls.update;
    // Everything in Cardboard mode is placed around the middle, so that's where the camera has to be. The library's
    // controls go by where they left it, so it's put back there for them
    let left: [number, number, number] | undefined;
    const toMiddle = () => {
      if (!camera) return;
      const { x, y, z } = camera.position;
      left ??= [x, y, z];
      camera.position.set(0, 0, 0);
      camera.updateMatrixWorld();
    };
    const putBack = () => {
      if (left) camera?.position.set(...left);
      left = undefined;
    };
    controls.update = () => {
      const facing = this.state === "idle" ? undefined : this.cameraOrientation();
      if (!facing || !camera) {
        putBack();
        update.call(controls);
        if (this.state === "idle") return;
        toMiddle();
        const { x, y, z, w } = camera?.quaternion ?? { x: 0, y: 0, z: 0, w: 1 };
        this.headControls.frameWithoutHead([x, y, z, w], performance.now());
        return;
      }
      // Otherwise the view jumps by however far the head has moved, when these controls take over again
      delete controls.lastAngle_;
      camera.quaternion.set(...facing);
      toMiddle();
    };
  }

  private head(): Quaternion | undefined {
    if (this.mouse) return this.mouse.head;
    const held = hasMotion() ? headOrientation(this.display) : undefined;
    return held && this.turned.head(held);
  }

  private cameraOrientation(): Quaternion | undefined {
    const head = this.head();
    if (!head) return undefined;
    if (!this.centred) this.recentre();
    const toCamera = (at: Quaternion) => this.tracker.camera(at);
    const now = performance.now();
    this.tracker.frame(head, now, this.headControls.busy, this.drifts);
    const shown = this.headControls.frame(head, toCamera, now, settings().headControls);
    if (this.shaped && partsOf(this.shaped).shape !== "360" && !this.headControls.busy)
      this.tracker.dragScreen(shown, this.edges, now);
    const draggable = this.vr.currentProjection_?.startsWith("180") && !this.headControls.busy;
    const seen = draggable && this.display?.deviceInfo_?.getFieldOfViewLeftEye?.();
    return this.tracker.camera(shown, seen ? { up: seen.upDegrees, edge: zoomedAngle(90, this.zoom) } : undefined);
  }

  private recentre(): void {
    const head = this.head();
    if (!head) return;
    this.tracker.recentre(head);
    this.centred = true;
  }

  /** Again once the phone is where it'll stay, both after entering and after it's turned on its side */
  private recentreAsItSettles(): () => void {
    this.centred = false;
    this.turned.start();
    // A mouse has nothing to settle, and the viewer may already have looked around with it
    if (!this.mouse) this.recentreIn(SETTLE_AFTER_ENTERING_MS);
    return () => {
      clearTimeout(this.recentring);
      this.turned.stop();
    };
  }

  private recentreIn(ms: number): void {
    clearTimeout(this.recentring);
    this.recentring = setTimeout(() => this.recentre(), ms);
  }

  /**
   * The display replaces the canvas's whole style, and leaves it like that. After a resize it also changes it again a
   * little later, even if Cardboard mode is over by then. So put it back whenever it changes, until the next time.
   */
  private keepCanvasStyle(): void {
    const canvas = this.vr.renderedCanvas;
    const style = canvas && this.canvases.get(canvas);
    if (!canvas || typeof style !== "string") return;
    const restore = () => {
      if (canvas.getAttribute("style") !== style) canvas.setAttribute("style", style);
    };
    restore();
    const observer = new MutationObserver(restore);
    observer.observe(canvas, { attributeFilter: ["style"] });
    this.undoWhenEntering = () => observer.disconnect();
  }

  private exit(): void {
    this.display?.exitPresent().catch(doNothing);
  }

  /** Moves Cardboard mode over to the new canvas */
  private async restart(): Promise<void> {
    this.state = "restarting";
    const ready = await this.ready();
    if (this.disposed) return;
    const wasPresenting = this.display?.isPresenting;
    window.dispatchEvent(new Event("vrdisplaydeactivate"));
    // Not if the viewer left meanwhile, or if the VR player went off
    if (wasPresenting && ready) window.dispatchEvent(new Event("vrdisplayactivate"));
    this.takeOverControls();
    // So that whatever happened is taken in as a change
    this.state = "presenting";
    this.look();
  }

  private dispose(): void {
    window.removeEventListener("vrdisplaypresentchange", this.look);
    const shown = presentedCanvas(this.display);
    if (shown && this.canvases.has(shown)) this.exit();
    releaseWindow(this.player);
    this.left();
  }
}
