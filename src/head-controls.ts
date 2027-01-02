import { Browse } from "./browse.ts";
import { clips } from "./clips.ts";
import { Covers } from "./covers.ts";
import { type Looking, MenuDepth } from "./depth.ts";
import { Dimmer } from "./dimmer.ts";
import { DriftSign } from "./drift-sign.ts";
import { drawMenu, drawNote, drawPointer, NOTE, type Note } from "./draw.ts";
import { FlickDetector } from "./flick.ts";
import { GamepadControls } from "./gamepad.ts";
import type { Drifting } from "./head-tracking.ts";
import type { IconName } from "./icons.ts";
import { type MarkerGroup, markerNear } from "./markers.ts";
import {
  ACROSS,
  type Action,
  CARD_PITCH,
  clock,
  contains,
  type Fit,
  isKinds,
  qualityWords,
  reasonsFor,
  isList,
  type ListPage,
  rowsSeen,
  GAP,
  sizeOf,
  stareBoxOf,
  stareMsFor,
  hasTimeline,
  isAfterSkip,
  isAside,
  LIST,
  type Page,
  QUEUE_PITCH,
  SAVED_PITCH,
  Stare,
  type Status,
  type Tile,
  tileAt,
  tilesFor,
  timelineAt,
} from "./menu.ts";
import { Panel } from "./panel.ts";
import { Previews } from "./previews.ts";
import { aboutX, angleBetween, DEGREES, multiply, type Quaternion, rollBetween } from "./quaternion.ts";
import { ratingWords } from "./rating.ts";
import { Recentring } from "./recentring.ts";
import { isOurPageOpen } from "./scene-links.ts";
import { beyondBand, type Range, Scroller, viewBeyond } from "./scroller.ts";
import { PlayButtons } from "./play-buttons.ts";
import { needsTap, play } from "./play.ts";
import { Spinner } from "./spinner.ts";
import { StillView, turnFrom } from "./still-view.ts";
import { findParts } from "./three-parts.ts";
import type { VideoActions } from "./video-actions.ts";
import { type Vr, warnOnce } from "./vr-internals.ts";
import { Waiting } from "./waiting.ts";
import type { Guess } from "./guess-kind.ts";
import type { Screening } from "./vr-kind.ts";
import { fastestFor, speedFor, Winder } from "./winder.ts";

/** What it asks of whatever's showing the video */
export interface Showing {
  screening(): Screening | undefined;
  /** What it seems to be, which may not be what it's shown as */
  detected(): Guess | undefined;
  show(as: Screening): void;
  /** In or out by a step, or back to normal */
  zoomBy(step: 1 | -1 | "normal"): void;
  /** How far in it's zoomed, where 1 is normal, and how far it can be */
  zoom(): { now: number; least: number; most: number };
  /** Has the video go along with the head, until it's let go or that's cancelled */
  hold(head: Quaternion): void;
  /** Leaves it where the head is, which is straight ahead for the viewer from now on */
  letGo(head: Quaternion): void;
  cancelHold(): void;
  /** Straight ahead for the viewer, and which way is up for them */
  base(): Quaternion;
  /** Whether what's looked at for a while comes round to the front */
  drifts(): boolean;
  toggleDrift(): void;
  /** What's coming round to the front now */
  drifting(): Drifting | undefined;
  /** How the picture's lined up with the lenses */
  fit(): Fit;
  moveLenses(byMm: number): void;
  /** To the other kind */
  changeHeadset(): void;
  /** So many percent bigger, or back to normal */
  resizePicture(by: number | "normal"): void;
  exit(): void;
}

/** Choosing a time takes more care */
const TIMELINE_STARE_MS = 1300;
/** Eyes and heads wander by this much of the timeline */
const TIMELINE_WANDER = 0.02;
/** Looking this close to a marker on it is looking at the marker */
const MARKER_REACH = 0.015;
/** How many of the queue are loaded beyond those that are seen */
const QUEUE_AHEAD = 6;
const LOOKED_AWAY_MS = 700;
/** How far past the menu's edges counts as looking away, in its pixels. About 9° */
const AWAY = 200;
const NOTE_MS = 1000;
/** How quickly the view goes back to where the head is after a list */
const BACK_MS = 120;
const NEEDS_TAP = "Tap the screen to play";
/** Which way from straight ahead it was, and in which eye's picture: the left's, the right's, or neither */
type Tapped = { toward: Quaternion; eye: -1 | 1 | 0 };
/** What's chosen from the menu may take some reading, such as markers' names */
const RESULT_MS = 3000;
/** These say what's just been done in their middle, where the title is, as a note would be over their buttons */
const SAYS_ITSELF: (Page | undefined)[] = [
  "main",
  "more",
  "display",
  "quality",
  "rate",
  "timeline",
  "skipped",
  "kept",
  "stuck",
];
/** For saying what the quality's being changed to, if that's known */
const upTo = (size: string | undefined): string => (size ? ` to ${size}` : "");

/** These say above their buttons what the video's waiting for */
const HAS_STATUS: (Page | undefined)[] = ["main", "more", "display", "quality", "rate", "timeline"];
/** The rest are for changing what the video looks like or where it's up to, so that has to be seen */
const DIMMED: (Page | undefined)[] = ["main", "more", "queue", "browse", "filter", "saved"];
/** The timeline goes away by itself this long after skipping, unless it's looked at */
const SKIPPED_MS = 3000;
/** The video's still what's being watched then, so it shows through unless the timeline's being used */
const ASIDE_OPACITY = 0.5;
const LOOKED_AT_MS = 300;
/** How much further up the timeline is then than in the menu. It's about 10° below the middle, which is quick to look at */
const SKIPPED_ABOVE = 8;
/** Having moved this far since, in degrees, the viewer may be looking for it, so they're shown where they're looking */
const LOOKING_FOR = 3;
/** Not while the head's still coming to rest from the flick */
const FLICK_OVER_MS = 300;
/** Looking down at the timeline and back up is much like a nod, and along it like a flick. So neither counts for so long */
const GLANCED_MS = 700;
/** Looking this far from where the button for playing from the start was put, in degrees, it's put there instead */
const STRAYED = 30;
/** Winding's Done button is this far down, and looking down at it plays normally */
const DONE_BELOW = 23;
const LOOKING_DOWN = -12;
/** Winding starts once the head is within this much of straight ahead */
const AHEAD = 4;
/** The middle of a note, timeline and all, is this far below the middle of the view */
const NOTE_BELOW = 13.5;
/** Each one draws the whole menu again */
const PROGRESS_STEPS = 24;
/**
 * The library draws nothing closer than a metre, or half that with the display's own sums. That's straight ahead, so the
 * far side of a close menu is cut off as the head turns away from it
 */
const NEAR = 0.02;
/** The wide menu has more in it than can be seen at that size, and it all goes to the GPU each time it's drawn */
const WIDE_DETAIL = 0.75;
const LIST_DETAIL = 0.85;
const POINTER_PX = 96;
const NOTE_DEGREES = 56;
/** The note's timeline is drawn again for each one */
const PLAYED_STEPS = 400;

/** A place on the timeline, from 0 to 1, and the marker that's there */
type Aim = { part: number; marker?: MarkerGroup };

type Panels = {
  /** Whichever is being used */
  menu: Panel;
  /** The one for a page. They're big, so each is made once it's needed */
  menuFor(page: Page): Panel;
  pointer: Panel;
  note: Panel;
  dimmer: Dimmer;
  spinner: Spinner;
  playButtons: PlayButtons;
  driftSign: DriftSign;
};

/** Controls the video by moving the head: flicks to skip, and a menu worked by staring */
export class HeadControls {
  private panels?: Panels;
  private flicks = new FlickDetector();
  private page?: Page;
  /** Where the head was when the menu opened */
  private openedFrom: Quaternion = [0, 0, 0, 1];
  /** The scene that was in the player then */
  private openedFor?: string;
  private stare = new Stare<string>();
  /** The tile that's being stared at, even if the head's just slipped off it */
  private staredAt?: Tile;
  private timeStare = new Stare<number>(TIMELINE_STARE_MS, (a, b) => Math.abs(a - b) < TIMELINE_WANDER);
  private awaySince?: number;
  private head: Quaternion = [0, 0, 0, 1];
  private skippedAt = 0;
  private skippedFrom: Quaternion = [0, 0, 0, 1];
  /** Whether the pointer's shown along with the timeline that comes up after skipping */
  private pointing = false;
  /** When the timeline was last looked at, if it's there by itself */
  private aimedAt = -Infinity;
  /** Whether it's been used to go somewhere, if so */
  private jumped = false;
  private winder?: Winder;
  private recentring?: { steps: Recentring; scene?: string };
  /** Whether there's any telling where the head is */
  private hasHead = true;
  /** Winding starts once the head is back to looking ahead, as the button for it is off to one side */
  private windReady = false;
  /** Which side of ahead that was. Below 0 is right */
  private windSide?: number;
  /** Where the screen's been tapped, as a turn from where the camera faces. It's for the next frame */
  private tapped?: Tapped;
  private readonly view = new StillView();
  private readonly depth = new MenuDepth();
  private readonly buttonDepth = new MenuDepth();
  private note?: Note & { until: number };
  /** What the note shows, to draw only what's changed */
  private noteDrawn = "";
  /** Shown for as long as it's set, whenever there's nothing else to say */
  status?: string;
  private readonly browse = new Browse();
  private readonly covers = new Covers();
  private readonly previews = new Previews();
  private readonly scrollers = { queue: new Scroller(), browse: new Scroller(), saved: new Scroller() };
  /** How many degrees above or below a list's still part is being looked at */
  private beyond = 0;
  /** How much less far up the view is than the head, for that. Also in degrees */
  private short = 0;
  private shortAt = 0;
  /** Whether a list's just been opened, by looking at something too far from its middle to keep it still */
  private arriving = false;
  /** Whether to ask for the video's type as soon as the menu can be opened */
  private unsure = false;
  private readonly gamepad: GamepadControls;
  /** What's drawn, to draw only what's changed */
  private drawn = "";
  private pointerStep = -1;
  /** Whether the menu's to close once the video plays, as that's been chosen */
  private closesOnPlay = false;
  private readonly waiting = new Waiting();
  /** Whether the menu has the button for playing from the start, in the place of another */
  private offersStart = false;

  constructor(
    private readonly actions: VideoActions,
    private readonly showing: Showing,
  ) {
    this.gamepad = new GamepadControls(
      actions,
      // Only one of them can be winding
      () => this.page === "wind" && this.close(),
      (speed, time, now) => this.saySpeed(speed, time, now),
      (words, now) => this.say(words, now),
    );
  }

  /** The VR player has started, with a new scene for it all to be put in */
  attach(vr: Vr): void {
    const open = this.openMenu();
    this.close();
    this.view.reset();
    this.short = 0;
    this.panels = undefined;
    this.depth.forget();
    const parts = findParts(vr);
    if (!parts) return warnOnce("The VR library has changed, so there are no head controls.");
    const menus = new Map<string, Panel>();
    const menuFor = (page: Page) => {
      const { width, height, degrees, flat } = sizeOf(page);
      const size = `${width} ${height}`;
      const detail = isList(page) ? LIST_DETAIL : isKinds(page) ? WIDE_DETAIL : 1;
      const menu = menus.get(size) ?? new Panel(parts, vr, width, height, degrees, 10, detail, flat);
      menus.set(size, menu);
      return menu;
    };
    this.panels = {
      menuFor,
      menu: menuFor("main"),
      note: new Panel(parts, vr, NOTE.width, NOTE.height + NOTE.timeline, NOTE_DEGREES, 11),
      pointer: new Panel(parts, vr, POINTER_PX, POINTER_PX, 3.5, 12),
      dimmer: new Dimmer(parts, vr, 9),
      spinner: new Spinner(parts, vr, 8),
      playButtons: new PlayButtons(parts, vr, 7),
      driftSign: new DriftSign(parts, vr, 6),
    };
    if (vr.camera) vr.camera.near = NEAR;
    this.drawn = "";
    this.pointerStep = -1;
    this.noteDrawn = "";
    // So that it's known by the time the menu's opened
    void this.actions.prepare();
    if (!open) return;
    this.panels.menu.place(open.from);
    this.matchDepth(open.from);
    this.turnTo(open.page);
    this.closesOnPlay = open.closesOnPlay;
  }

  /**
   * The menu that's open, if it's to stay as the VR player starts again for the same video. It does once that's loaded, and
   * a viewer who's already choosing something would otherwise choose from nothing, or from another page
   */
  private openMenu(): { page: Page; from: Quaternion; closesOnPlay: boolean } | undefined {
    const { page, closesOnPlay } = this;
    const from = this.panels?.menu.placedFrom;
    if (!page || !from || page === "wind" || isAside(page)) return undefined;
    if (!this.openedFor || this.openedFor !== this.actions.sceneInPlayer) return undefined;
    return { page, from, closesOnPlay };
  }

  /** Whether the head is being used for this, so looking around shouldn't also drag the video */
  get busy(): boolean {
    if (this.page === "kept" || this.page === "stuck") return performance.now() - this.aimedAt < GLANCED_MS;
    return this.page !== undefined || !!this.recentring || this.view.active || this.short !== 0;
  }

  /** The screen's been tapped. Opens the menu, or chooses what's there */
  tap(toward: Quaternion, eye: Tapped["eye"] = 0): void {
    const { player } = this.actions;
    // Now, as it has to be during the tap. The viewer's been asked for one, so it's for nothing else
    if (needsTap(player)) return play(player);
    if (this.panels) this.tapped = { toward, eye };
  }

  close(): void {
    this.stopRecentring();
    this.winder?.stop();
    this.winder = undefined;
    this.view.release();
    this.covers.clear();
    this.previews.clear();
    // What was skipped is part of it, rather than for after it's gone
    if (isAfterSkip(this.page)) this.note = undefined;
    this.page = undefined;
    if (!this.panels) return;
    this.panels.menu.visible = false;
    this.panels.pointer.visible = false;
  }

  /**
   * Call for every frame, with where the head is and how that becomes where the camera is
   *
   * @param flicks Whether flicks and nods do anything
   * @returns Where to show the head as being, which isn't where it is while winding
   */
  frame(head: Quaternion, toCamera: (head: Quaternion) => Quaternion, now: number, flicks: boolean): Quaternion {
    if (!this.panels) return head;
    this.head = head;
    const seen = this.steady(this.view.look(head, now, this.showing.base()), toCamera, now);
    const camera = toCamera(seen);
    const isCovered = !!this.page && !isAside(this.page) && this.page !== "wind";
    this.waiting.frame(this.actions.video, now, this.actions.player.currentTime(), this.actions.isConverted);
    if (this.waiting.isBrowsers && !this.actions.hasChosen && this.actions.lighter?.isQuick) this.keepPlace(now);
    const skipped = this.actions.skipUnplayable();
    if (skipped) {
      const words = `Your browser can't play this type of file, so your server is converting it${upTo(skipped.size)}`;
      this.say(words, now, undefined, undefined, RESULT_MS);
    }
    const lowered = this.actions.keepUp(now);
    if (lowered) {
      const words = `Your server can't keep up, so lowering the quality${upTo(lowered.size)}`;
      this.say(words, now, undefined, undefined, RESULT_MS);
    }
    this.waiting.tooSlow = this.actions.tooSlow;
    if (this.actions.isClipOver()) this.goOn();
    // Or it'd go round the pointer
    const isChoosing = this.page === "stuck" && now - this.aimedAt < LOOKED_AT_MS;
    this.panels.spinner.frame(this.waiting.isLoading, isCovered || isChoosing, camera, this.depth.now, now);
    const found = flicks ? this.flicks.add(head, now) : undefined;
    const watching = !this.recentring && (!this.page || isAside(this.page));
    const glanced = isAside(this.page) && now - this.aimedAt < GLANCED_MS;
    if (glanced) {
      // It wasn't meant as one
    } else if (found?.flick === "nod") {
      if (watching) this.open("main", found.from, toCamera(found.from));
      else if (this.page === "wind" || this.recentring) this.close();
    } else if (found && watching) {
      this.skip(found.flick === "right" ? 1 : -1, found.from, toCamera(found.from), now);
    }
    if (this.page === "skipped" && now - this.skippedAt > SKIPPED_MS) this.close();
    if (this.unsure) {
      this.unsure = false;
      if (!isKinds(this.page)) {
        // Or whatever it was doing, such as winding, would carry on behind this
        this.close();
        // The view may have been stopped, and now goes back to where the head is
        this.open("unsure", head, toCamera(head));
      }
    }
    const { tapped } = this;
    this.tapped = undefined;
    this.offerStart(head, toCamera, now, !!tapped);
    if (this.page === "wind") this.wind(head, now);
    if (this.recentring) this.recentre(this.recentring, head, toCamera, now, !!tapped);
    else if (tapped && !this.page) {
      if (this.isPlayButton(camera, tapped)) play(this.actions.player);
      else this.open("main", head, camera);
    } else if (this.page) this.look(camera, now, tapped);
    this.gamepad.frame(now);
    this.showNote(camera, now);
    const { player } = this.actions;
    const isTold =
      !!this.page || !!this.recentring || this.panels.note.visible || this.gamepad.active || this.panels.spinner.slow;
    const looked = this.panels.playButtons.frame({
      paused: player.paused() && !this.actions.video?.ended,
      hidden: isTold,
      camera,
      lookedFrom: this.page && this.panels.menu.placedFrom,
      time: player.currentTime(),
      seeking: !!this.actions.video?.seeking,
      distanceAt: (toward) => {
        this.buttonDepth.forget();
        this.buttonDepth.match(this.lookingAt(toward), now);
        return this.buttonDepth.now;
      },
      now,
    });
    if (!this.page && !this.recentring) {
      // Where the viewer's looking, if that isn't at what they're to follow
      const isAstray = !isTold && this.showing.drifting()?.followed === false;
      this.panels.pointer.visible = looked.progress !== undefined || isAstray;
      this.panels.pointer.distance = this.panels.playButtons.distance ?? this.depth.now;
      this.point(camera, looked.progress ?? 0);
      if (looked.chosen) play(player);
    }
    this.panels.driftSign.frame(this.showing.drifting(), isTold, this.depth.now, now);
    this.panels.dimmer.frame(DIMMED.includes(this.page), camera, now);
    return seen;
  }

  /** Whether a tap is on a button for playing, or the viewer's looking at one. Headsets' own buttons tap anywhere */
  private isPlayButton(camera: Quaternion, { toward, eye }: Tapped): boolean {
    const buttons = this.panels?.playButtons;
    const right = (eye * this.showing.fit().lensesMm) / 2000;
    return !!buttons && (buttons.isAt(multiply(camera, toward), { right, head: camera }) || buttons.isAt(camera));
  }

  /** Call instead for every frame in which there's no telling where the head is. The menu can still be tapped */
  frameWithoutHead(camera: Quaternion, now: number): void {
    this.stopRecentring();
    this.hasHead = false;
    this.frame(camera, (at) => at, now, false);
    this.hasHead = true;
  }

  /** The marker that was playing is over. It starts again while the menu's in use, as another video would close it */
  private goOn(): void {
    if (this.page === "wind") this.close();
    this.gamepad.stop();
    this.actions.finishClip(!!this.recentring || (!!this.page && !isAside(this.page)));
  }

  /** Cardboard mode is over */
  stop(): void {
    // On Stash's own page it's then just a video. On ours there's nothing but what's to go on with
    if (!isOurPageOpen()) clips.stop();
    this.close();
    this.panels?.dimmer.stop();
    this.panels?.spinner.stop();
    this.panels?.playButtons.stop();
    this.panels?.driftSign.stop();
    this.gamepad.stop();
    this.status = undefined;
    this.note = undefined;
    this.unsure = false;
    this.tapped = undefined;
  }

  /** Has the viewer choose the video's type */
  askForKind(): void {
    this.unsure = true;
  }

  /** Shows it for a moment */
  say(words: string, now: number, icon?: IconName, played?: number, ms = NOTE_MS): void {
    const markers = played === undefined ? undefined : this.markerParts();
    this.note = { words, icon, played, markers, until: now + ms };
  }

  private showNote(camera: Quaternion, now: number): void {
    const { note: panel } = this.panels ?? {};
    if (!panel) return;
    if (this.note && now > this.note.until) this.note = undefined;
    const asks = needsTap(this.actions.player) ? { words: NEEDS_TAP } : undefined;
    // The menu says it above its buttons, and otherwise it's for where the spinner is
    const waits = this.waiting.isLong && !this.page ? { words: this.waiting.words } : undefined;
    const status = this.status && this.page !== "stuck" ? { words: this.status } : undefined;
    const note: Note | undefined = asks ?? this.note ?? waits ?? status;
    panel.visible = !!note && !((asks || this.note) && SAYS_ITSELF.includes(this.page));
    if (!note || !panel.visible) return;
    panel.place(camera, NOTE_BELOW);
    const drawing = `${note.icon} ${note.words} ${note.played} ${note.markers}`;
    if (drawing === this.noteDrawn) return;
    this.noteDrawn = drawing;
    drawNote(panel.context, note);
    panel.drawn();
  }

  /** Shows the timeline for a while too, to see where that is and to go on from there */
  private skip(direction: 1 | -1, from: Quaternion, camera: Quaternion, now: number): void {
    // Most markers are shorter than what it'd skip
    if (this.actions.clip) return this.skipClip(direction, now);
    this.say(this.actions.skip(direction, now), now, undefined, undefined, SKIPPED_MS);
    this.skippedAt = now;
    this.skippedFrom = from;
    if (!isAfterSkip(this.page)) {
      this.pointing = false;
      this.jumped = false;
    }
    this.panels?.menu.place(camera, -SKIPPED_ABOVE);
    if (!isAfterSkip(this.page)) this.turnTo("skipped");
  }

  private skipClip(direction: 1 | -1, now: number): void {
    const { actions } = this;
    if (!(direction === 1 ? actions.hasNext : actions.hasPrevious))
      return this.say(direction === 1 ? "No next marker" : "No previous marker", now);
    if (direction === 1) actions.next();
    else actions.previous();
    this.say(clips.current?.title ?? "", now, direction === 1 ? "next" : "previous", undefined, RESULT_MS);
  }

  /** Has Stash convert the video from here on */
  private keepPlace(now: number): void {
    const place = clock(this.actions.player.currentTime());
    const { hasNoPicture } = this.waiting;
    const size = upTo(this.actions.keepPlace());
    const words = hasNoPicture
      ? `Lowering the quality${size}, as your browser can't show this part`
      : `Lowering the quality${size} to get to ${place} sooner`;
    this.say(words, now, undefined, undefined, RESULT_MS);
  }

  /** Has the button for playing from the start over the video, for as long as it's stuck and there's nothing else there */
  private offerStart(head: Quaternion, toCamera: (head: Quaternion) => Quaternion, now: number, tapped: boolean): void {
    const offers = this.waiting.isStuck && !needsTap(this.actions.player);
    if (this.page === "stuck") {
      if (!offers) return this.close();
      if (tapped || !this.strayed(head, now)) return;
    } else if (!offers || tapped || this.page || this.recentring || this.gamepad.active) return;
    this.open("stuck", head, toCamera(head));
    this.pointing = false;
    this.aimedAt = -Infinity;
    this.skippedFrom = head;
    this.skippedAt = now;
  }

  /** Whether the viewer's been looking elsewhere for a while */
  private strayed(head: Quaternion, now: number): boolean {
    if (angleBetween(head, this.openedFrom) < STRAYED * DEGREES) this.awaySince = undefined;
    else this.awaySince ??= now;
    return this.awaySince !== undefined && now - this.awaySince > LOOKED_AWAY_MS;
  }

  private open(page: Page, from: Quaternion, camera: Quaternion): void {
    void this.actions.prepare();
    this.openedFor = this.actions.sceneInPlayer;
    this.openedFrom = from;
    this.awaySince = undefined;
    this.matchDepth(camera);
    this.panels?.menu.place(camera);
    this.turnTo(page);
  }

  /** Has the menu seem to be just in front of what it's over */
  private matchDepth(camera: Quaternion): void {
    this.depth.match(this.lookingAt(camera), performance.now());
    this.setDepth();
  }

  /** Keeps it there as the video plays */
  private followDepth(camera: Quaternion, now: number): void {
    if (this.depth.follow(this.lookingAt(camera), now)) this.setDepth();
  }

  private lookingAt(camera: Quaternion): Looking {
    const eyesApart = this.showing.fit().lensesMm / 1000;
    const zoom = this.showing.zoom().now;
    return { video: this.actions.video, screening: this.showing.screening(), camera, zoom, eyesApart };
  }

  private setDepth(): void {
    const { menu, pointer, note } = this.panels ?? {};
    for (const panel of [menu, pointer, note]) if (panel) panel.distance = this.depth.now;
  }

  /** Whatever's being looked at has to be looked away from before it can be chosen */
  private stareAfresh(): void {
    this.stare = new Stare();
    this.stare.hold();
  }

  private turnTo(page: Page): void {
    this.page = page;
    this.closesOnPlay = false;
    // Whatever's now under the pointer wasn't what was chosen
    this.stareAfresh();
    this.drawn = "";
    this.arriving = isList(page);
    if (!this.panels) return;
    const { menu: before } = this.panels;
    const menu = this.panels.menuFor(page);
    if (menu !== before) {
      menu.replace(before);
      before.visible = false;
      this.panels.menu = menu;
    }
    menu.visible = true;
    if (!isAside(page)) menu.opacity = 1;
    this.panels.pointer.visible = !isAside(page);
  }

  /**
   * How far the menu has to be turned to be level. That's as the viewer sees it, and not with the ground: one that's above
   * them would look tilted from its sides, as a sign does
   */
  private tilt(camera: Quaternion): number {
    const from = this.panels?.menu.placedFrom;
    this.tilted = (from && rollBetween(from, camera)) ?? this.tilted;
    return this.tilted;
  }
  private tilted = 0;

  private wind(head: Quaternion, now: number): void {
    const { left, up } = turnFrom(this.openedFrom, head, this.showing.base());
    const { from, to } = this.actions.span;
    const sideways = speedFor(-left, fastestFor(to - from));
    const wanted = up < LOOKING_DOWN ? 1 : sideways;
    this.windSide ??= left;
    if (Math.abs(left) < AHEAD || left * this.windSide < 0) this.windReady = true;
    const speed = this.windReady ? wanted : 1;
    if (!this.winder) return;
    this.winder.wind(speed, now);
    this.saySpeed(speed, this.winder.time, now);
  }

  /** Shows where it's pointing, and does each step once the head's been still */
  private recentre(
    { steps, scene }: { steps: Recentring; scene?: string },
    head: Quaternion,
    toCamera: (head: Quaternion) => Quaternion,
    now: number,
    tapped: boolean,
  ): void {
    // There's nothing left of what was pointed at
    if (scene !== this.actions.sceneId) return this.stopRecentring();
    const { progress, does } = steps.frame(head, now, tapped);
    if (does === "hold") this.showing.hold(head);
    if (does === "let go") {
      this.showing.letGo(head);
      return this.stopRecentring();
    }
    const camera = toCamera(head);
    this.followDepth(camera, now);
    this.say(steps.words, now);
    if (this.panels) this.panels.pointer.visible = true;
    this.point(camera, progress);
  }

  /** Puts the video back, if it was being held */
  private stopRecentring(): void {
    if (!this.recentring) return;
    this.showing.cancelHold();
    this.recentring = undefined;
    if (this.panels) this.panels.pointer.visible = false;
    this.note = undefined;
  }

  private saySpeed(speed: number, time: number, now: number): void {
    const { from, to } = this.actions.span;
    const duration = to - from;
    const since = Math.max(0, time - from);
    const times = `${clock(since)} / ${clock(duration)}`;
    const played = duration > 0 ? Math.round(Math.min(1, since / duration) * PLAYED_STEPS) / PLAYED_STEPS : 0;
    if (speed === 1) this.say(`Look left or right   ${times}`, now, undefined, played);
    else this.say(`${Math.round(Math.abs(speed))}×   ${times}`, now, speed > 0 ? "forward" : "rewind", played);
  }

  /** What's in a list, where it's been scrolled to, and how far that can go */
  private list(page: ListPage, now: number): { shows: Partial<Status>; range: Range } {
    const { offset } = this.scrollers[page];
    if (page === "queue") {
      const { from, to } = rowsSeen(QUEUE_PITCH, offset);
      const near = this.actions.queue.between(from + 1 - QUEUE_AHEAD, to + QUEUE_AHEAD, now);
      const items = near.filter(({ number }) => number > from && number <= to);
      const { first, last } = this.actions.queue.known(now);
      const range = { from: (first - 1) * QUEUE_PITCH, to: (last - 1) * QUEUE_PITCH };
      return { shows: { queue: { items, offset } }, range };
    }
    if (page === "saved") {
      const filters = this.browse.savedFilters ?? [];
      // With one more, for none of them
      return { shows: { saved: { filters, offset } }, range: { from: 0, to: filters.length * SAVED_PITCH } };
    }
    const seen = rowsSeen(CARD_PITCH, offset);
    const from = seen.from * ACROSS;
    const items = this.browse.items(from, seen.to * ACROSS, now);
    const rows = Math.ceil((this.browse.count ?? 0) / ACROSS);
    // While it's being searched for, it stays where it was
    const range = { from: 0, to: this.browse.count === undefined ? offset : (rows - 1) * CARD_PITCH };
    const current = this.browse.kind === "markers" ? this.actions.clip?.id : this.actions.sceneId;
    return { shows: { browse: { items, from, offset, current } }, range };
  }

  /**
   * Looking above or below the middle of a list scrolls it, and the view then goes less far than the head, so that what's
   * in the list stays in view without having to look far
   */
  private steady(head: Quaternion, toCamera: (head: Quaternion) => Quaternion, now: number): Quaternion {
    const elapsed = now - this.shortAt;
    this.shortAt = now;
    if (isList(this.page)) {
      const beyond = beyondBand(this.panels?.menu.aboveMiddle(toCamera(head)) ?? 0);
      // It doesn't start scrolling until its middle's been looked at
      if (!beyond) this.arriving = false;
      this.beyond = this.arriving ? 0 : beyond;
      this.short = this.beyond - viewBeyond(this.beyond);
    } else {
      this.beyond = 0;
      this.short = Math.abs(this.short) < 0.1 ? 0 : this.short * Math.exp(-elapsed / BACK_MS);
    }
    return this.short ? multiply(head, aboutX(-this.short * DEGREES)) : head;
  }

  /** What to say where the videos would be, if there aren't any */
  private get browseSays(): string | undefined {
    const { count, failed, kind } = this.browse;
    const what = kind === "scenes" ? "videos" : "markers";
    if (failed && this.browse.wanted.saved) return `Couldn't get this filter's ${what} from Stash`;
    if (failed) return `Couldn't get the ${what} from Stash`;
    if (count === undefined) return `Finding ${what}...`;
    return count ? undefined : `No ${what} match the filters`;
  }

  /** The same for Stash's filters */
  private get savedSays(): string | undefined {
    const { savedFilters, savedFailed } = this.browse;
    if (savedFilters?.length) return undefined;
    if (savedFailed) return "Couldn't get the filters from Stash";
    return savedFilters ? `There are no filters for ${this.browse.kind} saved in Stash` : "Finding filters...";
  }

  private look(camera: Quaternion, now: number, tapped?: Tapped): void {
    const { panels, page } = this;
    if (!panels || !page) return;
    const { player } = this.actions;
    const isSlow = panels.spinner.slow;
    // So that it can be seen to have worked
    if (this.closesOnPlay && !player.paused() && !isSlow && this.canPlay()) return this.close();
    const screening = this.showing.screening();
    // The view doesn't turn with the head while winding, so it's the right way up already
    if (page !== "wind") panels.menu.spin(this.tilt(camera));
    // By what's behind the middle of the menu, rather than by which of its buttons is looked at
    this.followDepth(panels.menu.placedFrom, now);
    const at = panels.menu.lookedAt(camera);
    if (!tapped && page !== "wind" && !isAside(page) && this.lookedAway(at, now)) return this.close();

    const fit = page === "display" ? this.showing.fit() : undefined;
    const qualities = page === "more" || page === "quality" ? this.actions.qualities : undefined;
    const quality = page === "quality" && qualities ? qualityWords(qualities, this.actions.originalSize) : undefined;
    const detected = isKinds(page) ? this.showing.detected() : undefined;
    const list = isList(page) ? this.list(page, now) : undefined;
    const { isStuck } = this.waiting;
    // Whoever's staring at the one that was there didn't choose the one that's taking its place
    const isOnlyTimeline = page === "timeline" || page === "kept";
    const staredAt = this.staredAt?.action.do;
    const swapped = isStuck !== this.offersStart && (isOnlyTimeline || staredAt === "wind" || staredAt === "restart");
    if (swapped) this.stareAfresh();
    this.offersStart = isStuck;
    const tiles = tilesFor(page, {
      ...list?.shows,
      wanted: this.browse.wanted,
      kind: this.browse.kind,
      hasVrTag: this.browse.hasVrTag,
      hasQueue: this.actions.queue.exists(now),
      cantExit: isOurPageOpen(),
      noMotion: !this.hasHead,
      drifts: this.showing.drifts(),
      zoom: this.showing.zoom(),
      fit,
      qualities,
      stuck: isStuck,
      canKeepPlace: (page === "stuck" || isOnlyTimeline) && this.waiting.isBrowsers && !!this.actions.lighter,
      paused: player.paused(),
      playWaits: this.stare.waits && staredAt === "pause",
      muted: player.muted(),
      hasNext: this.actions.hasNext,
      hasPrevious: this.actions.hasPrevious,
      hasMarkers: this.actions.hasMarkers,
      playsMarkers: !!this.actions.clip,
      nextMarker: this.actions.hasMarker(1),
      previousMarker: this.actions.hasMarker(-1),
      addedO: this.actions.addedO,
      rating: this.actions.rating,
      ratingSystem: this.actions.ratingSystem,
      screening,
      detected,
    });
    const pointedAt = at && tileAt(tiles, at.x, at.y);
    const aimedAt = pointedAt?.disabled ? undefined : pointedAt;
    const isOnList = !!at && !!list && at.x > LIST.x - GAP && at.x < LIST.x + LIST.width + GAP;
    if (list && isList(page)) this.scrollers[page].frame(isOnList ? this.beyond : 0, list.range, now);
    // Nothing that's going past can be stared at
    const isPassing = isOnList && this.beyond !== 0;
    const lookedAt = isPassing ? undefined : aimedAt;
    const tile = at && lookedAt && contains(stareBoxOf(lookedAt), at.x, at.y) ? lookedAt : undefined;
    const said = this.note && now <= this.note.until ? this.note.words : undefined;
    const fitted = fit && `Lenses ${fit.lensesMm} mm apart, picture ${fit.picturePercent}%`;
    const { rating, ratingSystem } = this.actions;
    const rated =
      page === "rate" ? (rating === undefined ? "Not rated yet" : ratingWords(rating, ratingSystem)) : undefined;
    const title = isAside(page)
      ? undefined
      : page === "browse"
        ? this.browseSays
        : page === "saved"
          ? this.savedSays
          : this.actions.title;
    const waits = needsTap(player) ? NEEDS_TAP : isSlow || this.waiting.isLong ? this.waiting.words : undefined;
    const isIssue = !needsTap(player) && this.waiting.isLong;
    // Above the buttons for it
    const isAbove = HAS_STATUS.includes(page) || (page === "kept" && isStuck);
    const waitStatus = waits && isAbove ? { words: waits, isIssue } : undefined;
    // That page has no middle to say what's just been done in
    const status = page === "timeline" && said ? { words: said, isIssue: false } : waitStatus;
    // Those over the video have no title or other place for it
    const middle = (isAside(page) && !isAbove ? waits : undefined) ?? said ?? fitted ?? quality ?? rated ?? title;
    if (tapped) {
      const right = (tapped.eye * this.showing.fit().lensesMm) / 2000;
      const on = panels.menu.lookedAt(multiply(camera, tapped.toward), { right, head: camera });
      return this.choose(on, tiles, aimedAt, camera);
    }
    const aim = at && hasTimeline(page) ? this.aimAt(at.x, at.y) : undefined;
    const part = aim?.part;
    if (isAside(page)) {
      if (aim || tile) this.aimedAt = now;
      const inUse = page === "stuck" || isAbove || this.jumped || now - this.aimedAt < LOOKED_AT_MS;
      panels.menu.opacity = inUse ? 1 : ASIDE_OPACITY;
      const isLooking = angleBetween(this.head, this.skippedFrom) > LOOKING_FOR * DEGREES;
      if (isLooking && now - this.skippedAt > FLICK_OVER_MS) this.pointing = true;
      panels.pointer.visible = this.pointing || !!aim || !!tile;
      if (aim && page === "skipped") return this.turnTo("kept");
    }
    const names = aim?.marker?.names.join(", ");
    const frameAddress = aim?.marker?.picture;
    const markerFrame = frameAddress ? this.covers.frame(frameAddress, screening) : undefined;
    const markers = this.markerParts();
    const { from, to } = this.actions.span;
    const [time, duration] = [Math.max(0, player.currentTime() - from), to - from];

    // Not by its label: Pause becomes Play once chosen, and staring on would choose that too
    const keyOf = ({ action }: Tile) => JSON.stringify(action);
    const onTile = this.stare.look(tile && keyOf(tile), now, tile?.repeats, tile && stareMsFor(tile.action));
    const before = this.staredAt?.label;
    // Two can do the same, such as a star and the button for one more
    const isStaredAt = (each: Tile) => !each.disabled && each.label === before && keyOf(each) === this.stare.on;
    const stared = tile ?? (this.stare.on === undefined ? undefined : tiles.find(isStaredAt));
    this.staredAt = stared;
    // All of one of a list's lights up, though it can't all be stared at
    const lit = list ? (lookedAt ?? stared) : stared;
    if (isKinds(page)) this.previews.frame(this.actions.video, now);
    const coverOf = ({ picture, instead, vr, preview }: Tile) => {
      if (preview) return this.previews.get(preview);
      return picture ? this.covers.get(picture, vr, instead) : undefined;
    };
    const onTime = this.timeStare.look(part, now);
    // Up, so that it's there from the start, and doesn't go between one time and the next if it repeats
    const progress = Math.ceil(onTile.progress * PROGRESS_STEPS) / PROGRESS_STEPS;
    const drawing = JSON.stringify([
      page,
      progress,
      tiles,
      stared && tiles.indexOf(stared),
      lit && tiles.indexOf(lit),
      part?.toFixed(3),
      names,
      markers,
      Math.floor(time),
      from,
      duration,
      !!this.actions.sprites,
      !!markerFrame,
      middle,
      status,
      isKinds(page) && this.previews.version,
      detected,
      // Each is drawn once it's loaded
      list && tiles.map((each) => !!coverOf(each)),
    ]);
    if (drawing !== this.drawn) {
      this.drawn = drawing;
      const { sprites } = this.actions;
      drawMenu(
        panels.menu.context,
        page,
        tiles,
        lit,
        { from, time, duration, lookedAt: part, markers, names, sprites, picture: markerFrame, screening },
        lit && lit === stared ? progress : undefined,
        middle === undefined ? [] : [middle],
        coverOf,
        list && this.scrolled(page, list.range),
        detected && reasonsFor(detected),
        status,
      );
      panels.menu.drawn();
    }

    // On the menu, rather than in front of its sides
    panels.pointer.distance = panels.menu.distanceAt(camera);
    // Tiles have a bar of their own
    this.point(camera, onTime.progress);
    if (onTime.chosen && aim) this.goTo(aim);
    if (onTile.chosen && tile) this.act(tile.action, camera);
  }

  /** Whether there's enough of the video to play */
  private canPlay(): boolean {
    const { video } = this.actions;
    return !video || (!video.seeking && video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA);
  }

  /**
   * For a tap. Choosing what was tapped comes first, and then what's being looked at, as a headset's own button taps the
   * screen in the same place each time. Tapping away from the menu closes it
   */
  private choose(
    at: { x: number; y: number } | undefined,
    tiles: Tile[],
    lookedAt: Tile | undefined,
    camera: Quaternion,
  ): void {
    // Like a nod. There's nothing else to choose
    if (this.page === "wind") return this.close();
    this.stareAfresh();
    const aim = at && this.page && hasTimeline(this.page) ? this.aimAt(at.x, at.y) : undefined;
    const tile = (at && tileAt(tiles, at.x, at.y)) ?? lookedAt;
    if (aim) return this.goTo(aim);
    if (tile?.disabled) return;
    if (tile) return this.act(tile.action, camera);
    // It's as if there was no menu
    if (isAside(this.page)) return this.open("main", this.head, camera);
    const { width, height } = sizeOf(this.page ?? "main");
    if (!at || at.x < 0 || at.x > width || at.y < 0 || at.y > height) this.close();
  }

  /** What's there on the timeline, if that's where it is */
  private aimAt(x: number, y: number): Aim | undefined {
    const part = timelineAt(x, y);
    const { from, to } = this.actions.span;
    const duration = to - from;
    if (part === undefined || !duration) return part === undefined ? undefined : { part };
    const marker = markerNear(this.actions.markers, from + part * duration, MARKER_REACH * duration);
    return marker ? { part: Math.max(0, Math.min(1, (marker.seconds - from) / duration)), marker } : { part };
  }

  /** Where the markers are on the timeline, from 0 to 1 */
  private markerParts(): number[] {
    const { from, to } = this.actions.span;
    if (from === to) return [];
    return this.actions.markers
      .map(({ seconds }) => (seconds - from) / (to - from))
      .filter((part) => part >= 0 && part <= 1);
  }

  /** Goes to a place on the timeline, and leaves only that showing, so the video can be seen */
  private goTo({ part, marker }: Aim): void {
    const { from, to } = this.actions.span;
    this.actions.seek(marker?.seconds ?? from + part * (to - from));
    if (this.page === "main") this.turnTo("timeline");
    if (!isAside(this.page)) return;
    this.jumped = true;
    if (this.page === "skipped") this.turnTo("kept");
  }

  /** Nothing if it all fits */
  private scrolled(page: Page, { from, to }: Range): { from: number; shown: number } | undefined {
    if (!isList(page) || to <= from) return undefined;
    const all = to - from + LIST.height;
    return { from: (this.scrollers[page].offset - from) / all, shown: LIST.height / all };
  }

  private lookedAway(at: { x: number; y: number } | undefined, now: number): boolean {
    const { width, height } = sizeOf(this.page ?? "main");
    const near = at && at.x > -AWAY && at.x < width + AWAY && at.y > -AWAY && at.y < height + AWAY;
    if (near) this.awaySince = undefined;
    else this.awaySince ??= now;
    return this.awaySince !== undefined && now - this.awaySince > LOOKED_AWAY_MS;
  }

  private point(camera: Quaternion, progress: number): void {
    const { pointer } = this.panels ?? {};
    if (!pointer) return;
    pointer.place(camera);
    const step = Math.round(progress * PROGRESS_STEPS);
    if (step === this.pointerStep) return;
    this.pointerStep = step;
    drawPointer(pointer.context, POINTER_PX, step / PROGRESS_STEPS);
    pointer.drawn();
  }

  private act(action: Action, camera: Quaternion): void {
    const { actions, showing } = this;
    const say = (words: string | undefined) => {
      if (words) this.say(words, performance.now(), undefined, undefined, RESULT_MS);
    };
    switch (action.do) {
      case "open":
        if (action.page === "queue") {
          // With the one that's playing in the middle
          const { current } = this.actions.queue.known(performance.now());
          this.scrollers.queue.start((current - 1) * QUEUE_PITCH);
        }
        if (action.page === "browse" && this.browse.open(performance.now())) this.scrollers.browse.start(0);
        if (action.page === "saved") {
          this.scrollers.saved.start(0);
          void this.browse.findSaved();
        }
        return this.turnTo(action.page);
      case "close":
        return this.close();
      case "pause":
        this.closesOnPlay = actions.player.paused();
        return actions.togglePlaying();
      case "restart":
        this.closesOnPlay = true;
        return actions.playFromStart();
      case "keepPlace":
        // As playing from the start does
        this.closesOnPlay = true;
        return this.keepPlace(performance.now());
      case "quality":
        // So that it can be seen to have worked
        this.closesOnPlay = true;
        return actions.chooseQuality(action.src);
      case "mute":
        return actions.toggleMuted();
      case "marker":
        return say(actions.toMarker(action.direction));
      case "o":
        return void actions.toggleO().then(say);
      case "rate":
        return void actions.rate(action.rating).then(say);
      case "zoom":
        showing.zoomBy(action.by);
        return say(`Zoom ${Math.round(showing.zoom().now * 100)}%`);
      case "find":
        this.scrollers.browse.start(0);
        return this.browse.change({ show: action.show }, performance.now());
      case "only":
        this.scrollers.browse.start(0);
        return this.browse.change({ [action.the]: !this.browse.wanted[action.the] }, performance.now());
      case "sort":
        this.scrollers.browse.start(0);
        return this.browse.sortBy(action.by, performance.now());
      case "saved":
        this.scrollers.browse.start(0);
        this.browse.use(action.filter, performance.now());
        return this.turnTo("browse");
      case "watch": {
        this.close();
        const list = this.browse.kind === "markers" ? this.browse.clipsFrom(action.id) : undefined;
        if (list) return actions.playClips(list);
        actions.watchWhole();
        if (action.id !== actions.sceneId) this.browse.play(action.id);
        return;
      }
      case "kind":
        if (action.kind === this.browse.kind) return;
        this.scrollers.browse.start(0);
        return this.browse.turnTo(action.kind, performance.now());
      case "whole":
        actions.watchWhole();
        return say("Playing the whole video");
      case "queued":
        this.close();
        return this.actions.queue.play(action.number);
      case "lenses":
        return showing.moveLenses(action.by);
      case "headset":
        return showing.changeHeadset();
      case "picture":
        return showing.resizePicture(action.by);
      case "next":
        this.close();
        return actions.next();
      case "previous":
        this.close();
        return actions.previous();
      case "recentre":
        this.close();
        this.recentring = { steps: new Recentring(this.head, performance.now()), scene: actions.sceneId };
        return;
      case "drift":
        return showing.toggleDrift();
      case "exit":
        this.close();
        return showing.exit();
      case "show": {
        // It stays, to see whether that was right. But the VR player may start again, which closes it
        const { openedFrom } = this;
        const facing = this.menuFacing(camera);
        showing.show(action.as);
        this.open("kind", openedFrom, facing);
        return;
      }
      case "wind":
        // Or the speed it was winding at would be taken for the normal one
        this.gamepad.stop();
        this.winder = new Winder(actions.player, () => actions.span);
        this.windReady = false;
        this.windSide = undefined;
        this.view.hold(this.openedFrom);
        this.panels?.menu.place(this.menuFacing(camera), DONE_BELOW);
        return this.turnTo("wind");
    }
  }

  /** Where the camera faces when the head is where it was as the menu opened */
  private menuFacing(camera: Quaternion): Quaternion {
    return this.panels?.menu.placedFrom ?? camera;
  }
}
