import { detectKind, sceneOf } from "./detect-kind.ts";
import { hasMotion, readyDisplay } from "./display.ts";
import { HeadTracker } from "./head-tracking.ts";
import { askForMotion, motionMessage } from "./motion-permission.ts";
import { coverScreen, fillWindowOnce, keepScreenOn, releaseWindow, showMessage, showOnlyVideo } from "./page-chrome.ts";
import type { Quaternion } from "./quaternion.ts";
import { addGetInverse } from "./render-fixes.ts";
import { loadSettings, settings } from "./settings.ts";
import {
  type Controls,
  type Display,
  headOrientation,
  type Player,
  presentedCanvas,
  type Vr,
  warnOnce,
} from "./vr-internals.ts";
import { applyViewer } from "./viewers.ts";
import { VrButton } from "./vr-button.ts";

type State = "idle" | "presenting" | "restarting";

const READY_TIMEOUT_MS = 5000;
/** How long the phone takes to be put where it'll stay, after entering and after being turned sideways */
const SETTLE_AFTER_ENTERING_MS = 1200;
const SETTLE_AFTER_TURNING_MS = 700;

const VR_CHOICE = ".vjs-vr-selector .vjs-menu-item:not(:last-child)";
const VR_BUTTON = ".vjs-vr-selector > button";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const isSideways = () => window.innerWidth > window.innerHeight;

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
  private detecting = false;
  private entering = false;
  private tracker = new HeadTracker();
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
      init.call(vr);
      // Says nothing when the projection is "Off"
      this.look();
    };
    vr.on("initialized", () => this.started());
    player.on("loadedmetadata", () => this.look());
    window.addEventListener("vrdisplaypresentchange", this.look);
    // Before the player acts on the tap, so that it's this tap that asks
    for (const type of ["touchend", "click"]) player.el().addEventListener(type, this.tapped, { capture: true });
    player.on("dispose", () => {
      this.disposed = true;
      // Leaving Cardboard mode in the middle of this makes the player's Cardboard button throw
      queueMicrotask(() => this.dispose());
    });

    this.vrButton = new VrButton(player.el(), () => void this.enterFromButton());

    void loadSettings();
    if (vr.initialized_) this.started();
    else void this.useDisplay();
  }

  private readonly tapped = (event: Event): void => {
    const target = event.target instanceof Element ? event.target : undefined;
    // Opening the menu, or choosing from it
    if (target?.closest(".vjs-vr-selector")) void loadSettings();
    if (!target?.closest(`${VR_CHOICE}, ${VR_BUTTON}`)) return;
    void askForMotion().then((access) => {
      const message = motionMessage(access);
      if (message) showMessage(message);
    });
  };

  private readonly vrButton: VrButton;

  /** Goes into Cardboard mode in one tap, working out the kind of VR if this video's hasn't been chosen yet */
  private async enterFromButton(): Promise<void> {
    const video = this.player.el().querySelector("video");
    if (!video || this.detecting) return;
    if (this.isOn() && this.chosenFor === sceneOf(video)) return this.enter();
    // Now, while it's still the viewer's tap. It may also be needed for there to be a picture to look at
    this.startPlaying();
    const [scene, projection] = [sceneOf(video), this.chosen()];
    this.detecting = true;
    this.vrButton.busy = true;
    const kind = await detectKind(video).catch((error) => warnOnce(`Couldn't look at the video: ${error}`));
    this.detecting = false;
    this.vrButton.busy = false;
    // The viewer chose for themselves meanwhile, or went to another video
    if (this.disposed || this.chosen() !== projection) return;
    // A video that hasn't started may not have had its address yet
    if (scene && sceneOf(video) !== scene) return;

    const items = [...this.player.el().querySelectorAll<HTMLElement>(".vjs-vr-selector .vjs-menu-item")];
    const item = kind && items.find(({ textContent }) => textContent?.trim().startsWith(kind));
    if (!item) {
      showMessage("Couldn't tell what kind of VR this is. Choose it from the menu.");
      this.vrButton.openMenu();
      return;
    }
    // By way of the menu, so that it shows what was chosen
    item.click();
    this.chosenFor = sceneOf(video);
    void this.enter();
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
    if (!this.player.hasStarted?.()) this.player.play()?.catch(() => {});
  }

  /** The VR player has started, or started again, with a new canvas */
  private started(): void {
    addGetInverse(this.vr);
    const canvas = this.vr.renderedCanvas;
    if (canvas && !this.canvases.has(canvas)) {
      this.canvases.set(canvas, canvas.getAttribute("style"));
    }
    void this.useDisplay();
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
    const video = this.player.el().querySelector("video");
    this.chosenFor = video ? sceneOf(video) : undefined;
    if (this.isOn() && settings().enterAutomatically) void this.enter();
  }

  private async enter(): Promise<void> {
    if (this.state !== "idle" || this.entering) return;
    this.startPlaying();
    this.entering = true;
    const ready = await this.ready();
    this.entering = false;
    if (ready && this.state === "idle" && !presentedCanvas(this.display)) {
      window.dispatchEvent(new Event("vrdisplayactivate"));
    }
  }

  /** Waits for a VR player that's just started to be able to go into Cardboard mode */
  private async ready(): Promise<boolean> {
    const giveUpAt = Date.now() + READY_TIMEOUT_MS;
    const isReady = () => !!(this.display && this.vr.vrDisplay && this.vr.controls3d);
    while (!isReady() && this.vr.initialized_ && !this.disposed && Date.now() < giveUpAt) await wait(20);
    return isReady() && !!this.vr.initialized_ && !this.disposed;
  }

  private entered(): void {
    if (this.state === "presenting") return;
    this.state = "presenting";
    this.undoWhenEntering?.();
    this.takeOverControls();
    this.setLenses();
    if (!this.undo.length) {
      this.undo = [coverScreen(), keepScreenOn(), showOnlyVideo(), this.recentreAsItSettles()];
    }
  }

  private left(): void {
    if (this.state === "idle") return;
    this.state = "idle";
    for (const undo of this.undo.splice(0)) undo();
    this.keepCanvasStyle();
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
    controls.update = () => {
      const facing = this.state === "idle" ? undefined : this.cameraOrientation();
      if (!facing || !camera) return update.call(controls);
      // Otherwise the view jumps by however far the head has moved, when these controls take over again
      delete controls.lastAngle_;
      camera.quaternion.set(...facing);
      camera.updateMatrixWorld();
    };
  }

  private head(): Quaternion | undefined {
    return hasMotion() ? headOrientation(this.display) : undefined;
  }

  private cameraOrientation(): Quaternion | undefined {
    const head = this.head();
    if (!head) return undefined;
    if (!this.centred) this.recentre();
    const seen = this.vr.currentProjection_?.startsWith("180") && this.display?.deviceInfo_?.getFieldOfViewLeftEye?.();
    return this.tracker.camera(head, seen ? { up: seen.upDegrees, down: seen.downDegrees } : undefined);
  }

  private recentre(): void {
    const head = this.head();
    if (!head) return;
    this.tracker.recentre(head);
    this.centred = true;
  }

  private recentreAsItSettles(): () => void {
    this.centred = false;
    let timer = setTimeout(() => this.recentre(), SETTLE_AFTER_ENTERING_MS);
    let sideways = isSideways();
    const resized = () => {
      if (isSideways() === sideways) return;
      sideways = isSideways();
      clearTimeout(timer);
      if (sideways) timer = setTimeout(() => this.recentre(), SETTLE_AFTER_TURNING_MS);
    };
    window.addEventListener("resize", resized);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("resize", resized);
    };
  }

  /**
   * The display replaces the canvas's whole style, and leaves it like that. After a resize it also changes it again a
   * little later, even if Cardboard mode is over by then. So put it back whenever it changes, until the next time.
   */
  private keepCanvasStyle(): void {
    const canvas = this.vr.renderedCanvas;
    const style = canvas && this.canvases.get(canvas);
    if (!canvas || style == null) return;
    const restore = () => {
      if (canvas.getAttribute("style") !== style) canvas.setAttribute("style", style);
    };
    restore();
    const observer = new MutationObserver(restore);
    observer.observe(canvas, { attributeFilter: ["style"] });
    this.undoWhenEntering = () => observer.disconnect();
  }

  private exit(): void {
    this.display?.exitPresent().catch(() => {});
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
