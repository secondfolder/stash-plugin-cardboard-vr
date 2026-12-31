import { coverScreen, fillWindowOnce, keepScreenOn, releaseWindow } from "./page-chrome.ts";
import { addGetInverse, guardVertexArray } from "./render-fixes.ts";
import { type Display, findDisplay, type Player, presentedCanvas, type Vr, warnOnce } from "./vr-internals.ts";

type State = "idle" | "presenting" | "restarting";

const RESTART_TIMEOUT_MS = 5000;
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
  private undo: (() => void)[] = [];
  private undoWhenEntering?: () => void;

  constructor(
    private readonly player: Player,
    private readonly vr: Vr,
  ) {
    fillWindowOnce(player);

    const init = vr.init;
    vr.init = () => {
      init.call(vr);
      // Says nothing when the projection is "Off"
      this.look();
    };
    vr.on("initialized", () => this.started());
    player.on("loadedmetadata", () => this.look());
    window.addEventListener("vrdisplaypresentchange", this.look);
    player.on("dispose", () => {
      this.disposed = true;
      // Leaving Cardboard mode in the middle of this makes the player's Cardboard button throw
      queueMicrotask(() => this.dispose());
    });

    if (vr.initialized_) this.started();
    else void this.useDisplay();
  }

  /** The VR player has started, or started again, with a new canvas */
  private started(): void {
    addGetInverse(this.vr);
    const canvas = this.vr.renderedCanvas;
    if (canvas) this.canvases.set(canvas, canvas.getAttribute("style"));
    void this.useDisplay();
    this.look();
  }

  private async useDisplay(): Promise<void> {
    try {
      this.display ??= await findDisplay();
    } catch (error) {
      warnOnce(`Couldn't find the Cardboard display: ${error}`);
    }
    if (!this.display) return;
    guardVertexArray(this.display);
    this.look();
  }

  private readonly look = (): void => {
    if (this.state === "restarting" || this.disposed) return;
    const shown = presentedCanvas(this.display);
    if (!shown || !this.canvases.has(shown)) return this.left();
    if (shown === this.vr.renderedCanvas && shown.isConnected) return this.entered();
    // Cardboard mode is showing a canvas that's gone. Either there's a new one, or the VR player is off
    if (this.vr.initialized_) void this.restart();
    else this.exit();
  };

  private entered(): void {
    if (this.state === "presenting") return;
    this.state = "presenting";
    this.undoWhenEntering?.();
    if (!this.undo.length) this.undo = [coverScreen(), keepScreenOn()];
  }

  private left(): void {
    if (this.state === "idle") return;
    this.state = "idle";
    for (const undo of this.undo.splice(0)) undo();
    this.keepCanvasStyle();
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
    const giveUpAt = Date.now() + RESTART_TIMEOUT_MS;
    const ready = () => this.vr.vrDisplay && this.vr.controls3d;
    while (!ready() && this.vr.initialized_ && !this.disposed && Date.now() < giveUpAt) await wait(20);
    if (this.disposed) return;
    const wasPresenting = this.display?.isPresenting;
    window.dispatchEvent(new Event("vrdisplaydeactivate"));
    // Not if the viewer left meanwhile, or if the VR player went off
    if (wasPresenting && ready() && this.vr.initialized_) window.dispatchEvent(new Event("vrdisplayactivate"));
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
