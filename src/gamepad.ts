import type { VideoActions } from "./video-actions.ts";
import { fastestFor, speedForPush, Winder } from "./winder.ts";

/** Sticks don't come back to exactly the middle */
const LOOSE = 0.2;
/** Nearly all the way */
const PUSHED = 0.85;
/** Back far enough to count as let go, for the next push to count as another */
const LET_GO = 0.5;

type Push = { x: number; y: number };

/** How far each gamepad's right stick is pushed, from -1 to 1, right and down. The one that's pushed the furthest */
function rightStick(): Push {
  let most: Push = { x: 0, y: 0 };
  for (const pad of navigator.getGamepads?.() ?? []) {
    const [, , x, y] = pad?.axes ?? [];
    if (x !== undefined && y !== undefined && Math.hypot(x, y) > Math.hypot(most.x, most.y)) most = { x, y };
  }
  return most;
}

/** Controls the video with a gamepad's right stick: sideways to rewind and go forward, and up and down to change video */
export class GamepadControls {
  private winder?: Winder;
  /** Pushed up or down already, so the same push doesn't go on to another video */
  private pushed = false;

  constructor(
    private readonly actions: VideoActions,
    /** Called before winding, or changing video, for anything else that's winding to stop */
    private readonly starting: () => void,
    /** Called for every frame while winding */
    private readonly winding: (speed: number, time: number, now: number) => void,
    private readonly say: (words: string, now: number) => void,
  ) {}

  /** Call for every frame */
  frame(now: number): void {
    const { x, y } = rightStick();
    if (this.pushed) {
      // Not winding either, until it's been let go, as it may come back off to one side
      if (Math.hypot(x, y) < LET_GO) this.pushed = false;
      return;
    }
    if (Math.abs(y) >= PUSHED && Math.abs(y) > Math.abs(x)) {
      this.pushed = true;
      this.stop();
      return this.change(y > 0 ? "next" : "previous", now);
    }
    if (Math.abs(x) < LOOSE) return this.stop();
    if (!this.winder) {
      this.starting();
      this.winder = new Winder(this.actions.player, () => this.actions.span);
    }
    const part = Math.min(1, (Math.abs(x) - LOOSE) / (1 - LOOSE));
    const { from, to } = this.actions.span;
    const speed = Math.sign(x) * speedForPush(part, fastestFor(to - from));
    this.winder.wind(speed, now);
    this.winding(speed, this.winder.time, now);
  }

  private change(to: "next" | "previous", now: number): void {
    const { actions } = this;
    const what = actions.clip ? "marker" : "video";
    if (!(to === "next" ? actions.hasNext : actions.hasPrevious)) return this.say(`No ${to} ${what}`, now);
    // Winding with the head would carry on in the other video, from where this one was
    this.starting();
    this.say(`${to === "next" ? "Next" : "Previous"} ${what}`, now);
    actions[to]();
  }

  /** Whether it's winding */
  get active(): boolean {
    return !!this.winder;
  }

  /** Goes back to how the video was playing */
  stop(): void {
    this.winder?.stop();
    this.winder = undefined;
  }
}
