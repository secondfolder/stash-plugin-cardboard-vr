import { Browse } from "./browse.ts";
import { Covers } from "./covers.ts";
import { type Looking, MenuDepth } from "./depth.ts";
import { DepthTest } from "./depth-test.ts";
import { Dimmer } from "./dimmer.ts";
import { drawMenu, drawNote, drawPointer, NOTE, type Note } from "./draw.ts";
import { FlickDetector } from "./flick.ts";
import { GamepadControls } from "./gamepad.ts";
import type { IconName } from "./icons.ts";
import { type MarkerGroup, markerNear } from "./markers.ts";
import {
  ACROSS,
  type Action,
  CARD_PITCH,
  clock,
  type Fit,
  isKinds,
  isList,
  rowsSeen,
  GAP,
  sizeOf,
  stareBoxOf,
  hasTimeline,
  isAside,
  LIST,
  type Page,
  QUEUE_PITCH,
  Stare,
  type Status,
  type Tile,
  tileAt,
  tilesFor,
  timelineAt,
} from "./menu.ts";
import { aboutScreen } from "./page-chrome.ts";
import { Panel } from "./panel.ts";
import { Previews } from "./previews.ts";
import { aboutX, angleBetween, DEGREES, multiply, type Quaternion, rollBetween } from "./quaternion.ts";
import { Queue } from "./queue.ts";
import { beyondBand, type Range, Scroller, viewBeyond } from "./scroller.ts";
import { Spin } from "./spin.ts";
import { Spinner } from "./spinner.ts";
import { StillView, turnFrom } from "./still-view.ts";
import { isTestBuild } from "./test-builds.ts";
import { findParts } from "./three-parts.ts";
import type { VideoActions } from "./video-actions.ts";
import { type Vr, warnOnce } from "./vr-internals.ts";
import type { Screening } from "./vr-kind.ts";
import { fastestFor, speedFor, Winder } from "./winder.ts";

/** What it asks of whatever's showing the video */
export interface Showing {
  screening(): Screening | undefined;
  show(as: Screening): void;
  resize(by: number): void;
  recentre(head: Quaternion): void;
  /** How the picture's lined up with the lenses */
  fit(): Fit;
  moveLenses(byMm: number): void;
  /** So many percent bigger, or back to normal */
  resizePicture(by: number | "normal"): void;
  exit(): void;
}

const STARE_MS = 1000;
/** Choosing a time takes more care */
const TIMELINE_STARE_MS = 1300;
/** Eyes and heads wander by this much of the timeline */
const TIMELINE_WANDER = 0.02;
/** Looking this close to a marker on it is looking at the marker */
const MARKER_REACH = 0.015;
/** Videos' pictures are there to be looked at, so choosing one takes longer, and doesn't seem to have begun for a while */
const CARD_STARE_MS = 2200;
const CARD_SEEMS_FROM = 0.3;
/** How many of the queue are loaded beyond those that are seen */
const QUEUE_AHEAD = 6;
const LOOKED_AWAY_MS = 700;
/** How far past the menu's edges counts as looking away, in its pixels. About 9° */
const AWAY = 200;
const NOTE_MS = 1000;
/** How quickly the view goes back to where the head is after a list */
const BACK_MS = 120;
/** What's chosen from the menu may take some reading, such as markers' names */
const RESULT_MS = 3000;
/** These say what's just been done in their middle, where the title is, as a note would be over their buttons */
const SAYS_ITSELF: (Page | undefined)[] = ["main", "more", "display", "skipped", "kept"];
/** The rest are for changing what the video looks like or where it's up to, so that has to be seen */
const DIMMED: (Page | undefined)[] = ["main", "more", "queue", "browse", "filter"];
/** The timeline goes away by itself this long after skipping, unless it's looked at */
const SKIPPED_MS = 3000;
/** How much further up the timeline is then than in the menu. It's about 10° below the middle, which is quick to look at */
const SKIPPED_ABOVE = 8;
/** Having moved this far since, in degrees, the viewer may be looking for it, so they're shown where they're looking */
const LOOKING_FOR = 3;
/** Not while the head's still coming to rest from the flick */
const FLICK_OVER_MS = 300;
/** Looking down at the timeline and back up is much like a nod, and along it like a flick. So neither counts for so long */
const GLANCED_MS = 700;
/** Looking back from where that ends the depth test isn't a nod either */
const TESTED_MS = 1500;
const EXPLAINED_MS = 2500;
const RESIZE_STEP = 1.1;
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
};

/** Controls the video by moving the head: flicks to skip, and a menu worked by staring */
export class HeadControls {
  private panels?: Panels;
  private flicks = new FlickDetector();
  private page?: Page;
  /** Where the head was when the menu opened */
  private openedFrom: Quaternion = [0, 0, 0, 1];
  /** How far the head's been tilted since then, which the menu turns with */
  private spin = new Spin([0, 0, 0, 1]);
  private stare = new Stare<string>(STARE_MS);
  private timeStare = new Stare<number>(TIMELINE_STARE_MS, (a, b) => Math.abs(a - b) < TIMELINE_WANDER);
  private awaySince?: number;
  private head: Quaternion = [0, 0, 0, 1];
  private skippedAt = 0;
  private skippedFrom: Quaternion = [0, 0, 0, 1];
  /** Whether the pointer's shown along with the timeline that comes up after skipping */
  private pointing = false;
  /** When the timeline was last looked at, if it's there by itself */
  private aimedAt = -Infinity;
  private winder?: Winder;
  /** Winding starts once the head is back to looking ahead, as the button for it is off to one side */
  private windReady = false;
  /** Which side of ahead that was. Below 0 is right */
  private windSide?: number;
  /** Where the screen's been tapped, as a turn from where the camera faces. It's for the next frame */
  private tapped?: Quaternion;
  private readonly view = new StillView();
  private readonly depth = new MenuDepth();
  private depthTest?: DepthTest;
  /** How far away the pointer was when it was put over something, for that */
  private placedAway = 0;
  private placedWhen = 0;
  private testedAt = -Infinity;
  private note?: Note & { until: number };
  /** What the note shows, to draw only what's changed */
  private noteDrawn = "";
  /** Shown for as long as it's set, whenever there's nothing else to say */
  status?: string;
  private readonly queue = new Queue();
  private readonly browse = new Browse();
  private readonly covers = new Covers();
  private readonly previews = new Previews();
  private readonly scrollers = { queue: new Scroller(), browse: new Scroller() };
  /** How many degrees above or below a list's still part is being looked at */
  private beyond = 0;
  /** How much less far up the view is than the head, for that. Also in degrees */
  private short = 0;
  private shortAt = 0;
  /** Where the menu was before a list was put where the viewer was looking, to go back to */
  private beforeList?: Quaternion;
  /** Whether to ask for the video's type as soon as the menu can be opened */
  private unsure = false;
  private readonly gamepad: GamepadControls;
  /** What's drawn, to draw only what's changed */
  private drawn = "";
  private pointerStep = -1;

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
    };
    if (vr.camera) vr.camera.near = NEAR;
    this.drawn = "";
    this.pointerStep = -1;
    this.noteDrawn = "";
    // So that it's known by the time the menu's opened
    void this.actions.prepare();
  }

  /** Whether the head is being used for this, so looking around shouldn't also drag the video */
  get busy(): boolean {
    if (this.page === "kept") return performance.now() - this.aimedAt < GLANCED_MS;
    return this.page !== undefined || this.view.active || this.short !== 0 || this.depthTest !== undefined;
  }

  /** The screen's been tapped. Opens the menu, or chooses what's there */
  tap(toward: Quaternion): void {
    if (this.panels) this.tapped = toward;
  }

  close(): void {
    this.winder?.stop();
    this.winder = undefined;
    this.depthTest = undefined;
    this.view.release();
    this.covers.clear();
    this.previews.clear();
    // What was skipped is part of it, rather than for after it's gone
    if (isAside(this.page)) this.note = undefined;
    this.page = undefined;
    this.beforeList = undefined;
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
    const seen = this.steady(this.view.look(head, now), toCamera, now);
    const camera = toCamera(seen);
    const isCovered = !!this.page && !isAside(this.page) && this.page !== "wind";
    this.panels.spinner.frame(this.actions.video, isCovered, camera, this.depth.now, now);
    const found = flicks ? this.flicks.add(head, now) : undefined;
    if (this.depthTest) {
      this.testDepth(this.depthTest, head, camera, now);
      return seen;
    }
    const watching = !this.page || isAside(this.page);
    const glanced = isAside(this.page) && now - this.aimedAt < GLANCED_MS;
    if (glanced || now - this.testedAt < TESTED_MS) {
      // It wasn't meant as one
    } else if (found?.flick === "nod") {
      if (watching) this.open("main", found.from, toCamera(found.from));
      else if (this.page === "wind") this.close();
    } else if (found && watching) {
      this.skip(found.flick === "right" ? 1 : -1, found.from, toCamera(found.from), now);
    }
    if (this.page === "skipped" && now - this.skippedAt > SKIPPED_MS) this.close();
    if (this.unsure) {
      this.unsure = false;
      if (this.page !== "kind") {
        // Or whatever it was doing, such as winding, would carry on behind this
        this.close();
        // The view may have been stopped, and now goes back to where the head is
        this.open("unsure", head, toCamera(head));
      }
    }
    const { tapped } = this;
    this.tapped = undefined;
    if (this.page === "wind") this.wind(head, now);
    if (tapped && !this.page) this.open("main", head, camera);
    else if (this.page) this.look(camera, now, tapped && multiply(camera, tapped));
    this.gamepad.frame(now);
    this.showNote(camera, now);
    this.panels.dimmer.frame(DIMMED.includes(this.page), camera, now);
    return seen;
  }

  /** Call instead for every frame in which there's no telling where the head is. The menu can still be tapped */
  frameWithoutHead(camera: Quaternion, now: number): void {
    this.frame(camera, (at) => at, now, false);
  }

  /** Cardboard mode is over */
  stop(): void {
    this.close();
    this.panels?.dimmer.stop();
    this.panels?.spinner.stop();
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
    const note: Note | undefined = this.note ?? (this.status ? { words: this.status } : undefined);
    panel.visible = !!note && !(this.note && SAYS_ITSELF.includes(this.page));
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
    this.say(this.actions.skip(direction, now), now, undefined, undefined, SKIPPED_MS);
    this.skippedAt = now;
    this.skippedFrom = from;
    if (!isAside(this.page)) this.pointing = false;
    this.spin = new Spin(from);
    this.panels?.menu.place(camera, -SKIPPED_ABOVE);
    if (!isAside(this.page)) this.turnTo("skipped");
  }

  private open(page: Page, from: Quaternion, camera: Quaternion): void {
    void this.actions.prepare();
    this.openedFrom = from;
    this.awaySince = undefined;
    this.spin = new Spin(from);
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
    return { video: this.actions.video, screening: this.showing.screening(), camera, eyesApart };
  }

  private setDepth(): void {
    const { menu, pointer, note } = this.panels ?? {};
    for (const panel of [menu, pointer, note]) if (panel) panel.distance = this.depth.now;
  }

  /** With nothing showing but the pointer, and words about it */
  private testDepth(test: DepthTest, head: Quaternion, camera: Quaternion, now: number): void {
    const step = test.frame(head, now);
    const about = () => this.depth.about("Cursor");
    if (step.is === "done" || this.tapped) {
      this.tapped = undefined;
      this.testedAt = now;
      this.close();
      this.say(about(), now, undefined, undefined, RESULT_MS);
    } else if (step.is === "aiming") {
      this.followDepth(camera, now);
      this.say("Look at something in the video and keep still", now);
    } else if (step.is === "placed") {
      this.view.lock(head);
      this.matchDepth(camera);
      this.placedAway = this.depth.distance;
      this.placedWhen = now;
    } else {
      this.depth.moveTo(this.placedAway * step.times);
      this.setDepth();
      const explains = now - this.placedWhen < EXPLAINED_MS;
      this.say(explains ? "Turn left or right to move the cursor, look up or down to finish" : about(), now);
    }
    if (this.depthTest) this.point(camera, step.is === "aiming" ? step.still : 0);
    this.gamepad.frame(now);
    this.showNote(camera, now);
    this.panels?.dimmer.frame(false, camera, now);
  }

  /** Whatever's being looked at has to be looked away from before it can be chosen */
  private stareAfresh(): void {
    this.stare = new Stare(STARE_MS);
    this.stare.hold();
  }

  private turnTo(page: Page): void {
    this.page = page;
    // Whatever's now under the pointer wasn't what was chosen
    this.stareAfresh();
    this.drawn = "";
    if (!this.panels) return;
    const { menu: before } = this.panels;
    const menu = this.panels.menuFor(page);
    if (menu !== before) {
      menu.replace(before);
      before.visible = false;
      this.panels.menu = menu;
    }
    menu.visible = true;
    this.panels.pointer.visible = !isAside(page);
  }

  /** Lists go where the viewer's looking, or they'd start scrolling straight away */
  private centre(page: Page, camera: Quaternion): void {
    const { menu } = this.panels ?? {};
    if (!menu) return;
    if (isList(page)) {
      this.beforeList ??= menu.placedFrom;
      menu.place(camera);
      this.spin = new Spin(this.head);
    } else if (this.beforeList && page !== "filter") {
      menu.place(this.beforeList);
      this.beforeList = undefined;
    }
  }

  /**
   * How far the menu has to be turned to be level. That's as the viewer sees it, and not with the ground: one that's above
   * them would look tilted from its sides, as a sign does
   */
  private tilt(camera: Quaternion): number {
    if (this.levelWithRoom) return this.spin.since(this.head);
    const from = this.panels?.menu.placedFrom;
    this.tilted = (from && rollBetween(from, camera)) ?? this.tilted;
    return this.tilted;
  }
  private tilted = 0;
  /** How it was before, for comparing them */
  private levelWithRoom = false;

  private wind(head: Quaternion, now: number): void {
    const { left, up } = turnFrom(this.openedFrom, head);
    const sideways = speedFor(-left, fastestFor(this.actions.player.duration()));
    const wanted = up < LOOKING_DOWN ? 1 : sideways;
    this.windSide ??= left;
    if (Math.abs(left) < AHEAD || left * this.windSide < 0) this.windReady = true;
    const speed = this.windReady ? wanted : 1;
    if (!this.winder) return;
    this.winder.wind(speed, now);
    this.saySpeed(speed, this.winder.time, now);
  }

  private saySpeed(speed: number, time: number, now: number): void {
    const duration = this.actions.player.duration();
    const times = `${clock(time)} / ${clock(duration)}`;
    const played = duration > 0 ? Math.round(Math.min(1, time / duration) * PLAYED_STEPS) / PLAYED_STEPS : 0;
    if (speed === 1) this.say(`Look left or right   ${times}`, now, undefined, played);
    else this.say(`${Math.round(Math.abs(speed))}×   ${times}`, now, speed > 0 ? "forward" : "rewind", played);
  }

  /** What's in a list, where it's been scrolled to, and how far that can go */
  private list(page: "queue" | "browse", now: number): { shows: Partial<Status>; range: Range } {
    const { offset } = this.scrollers[page];
    if (page === "queue") {
      const { from, to } = rowsSeen(QUEUE_PITCH, offset);
      const near = this.queue.between(from + 1 - QUEUE_AHEAD, to + QUEUE_AHEAD, now);
      const items = near.filter(({ number }) => number > from && number <= to);
      const { first, last } = this.queue.known(now);
      const range = { from: (first - 1) * QUEUE_PITCH, to: (last - 1) * QUEUE_PITCH };
      return { shows: { queue: { items, offset } }, range };
    }
    const seen = rowsSeen(CARD_PITCH, offset);
    const from = seen.from * ACROSS;
    const items = this.browse.items(from, seen.to * ACROSS, now);
    const rows = Math.ceil((this.browse.count ?? 0) / ACROSS);
    // While it's being searched for, it stays where it was
    const range = { from: 0, to: this.browse.count === undefined ? offset : (rows - 1) * CARD_PITCH };
    return { shows: { browse: { items, from, offset, current: this.actions.sceneId } }, range };
  }

  /**
   * Looking above or below the middle of a list scrolls it, and the view then goes less far than the head, so that what's
   * in the list stays in view without having to look far
   */
  private steady(head: Quaternion, toCamera: (head: Quaternion) => Quaternion, now: number): Quaternion {
    const elapsed = now - this.shortAt;
    this.shortAt = now;
    if (isList(this.page)) {
      this.beyond = beyondBand(this.panels?.menu.aboveMiddle(toCamera(head)) ?? 0);
      this.short = this.beyond - viewBeyond(this.beyond);
    } else {
      this.beyond = 0;
      this.short = Math.abs(this.short) < 0.1 ? 0 : this.short * Math.exp(-elapsed / BACK_MS);
    }
    return this.short ? multiply(head, aboutX(-this.short * DEGREES)) : head;
  }

  /** What to say where the videos would be, if there aren't any */
  private get browseSays(): string | undefined {
    const { count, failed } = this.browse;
    if (failed) return "Couldn't get the videos from Stash";
    if (count === undefined) return "Finding videos...";
    return count ? undefined : "No videos match the filters";
  }

  /** @param tapped Which way the camera would face to look at what's been tapped */
  private look(camera: Quaternion, now: number, tapped?: Quaternion): void {
    const { panels, page } = this;
    if (!panels || !page) return;
    const { player } = this.actions;
    const screening = this.showing.screening();
    // The view doesn't turn with the head while winding, so it's the right way up already
    if (page !== "wind") panels.menu.spin(this.tilt(camera));
    // By what's behind the middle of the menu, rather than by which of its buttons is looked at
    this.followDepth(panels.menu.placedFrom, now);
    const at = panels.menu.lookedAt(camera);
    if (!tapped && page !== "wind" && !isAside(page) && this.lookedAway(at, now)) return this.close();

    const fit = page === "display" ? this.showing.fit() : undefined;
    const list = isList(page) ? this.list(page, now) : undefined;
    const tiles = tilesFor(page, {
      ...list?.shows,
      wanted: this.browse.wanted,
      hasVrTag: this.browse.hasVrTag,
      hasQueue: page === "more" && this.queue.exists(now),
      fit,
      level: isTestBuild() ? (this.levelWithRoom ? "room" : "view") : undefined,
      depth: page === "main" && isTestBuild() ? this.depth.about("Menu") : undefined,
      paused: player.paused(),
      muted: player.muted(),
      hasNext: this.actions.hasNext,
      hasPrevious: this.actions.hasPrevious,
      hasMarkers: this.actions.hasMarkers,
      nextMarker: this.actions.hasMarker(1),
      previousMarker: this.actions.hasMarker(-1),
      addedO: this.actions.addedO,
      screening,
    });
    const pointedAt = at && tileAt(tiles, at.x, at.y);
    const aimedAt = pointedAt?.disabled ? undefined : pointedAt;
    const isOnList = !!at && !!list && at.x > LIST.x - GAP && at.x < LIST.x + LIST.width + GAP;
    if (list && isList(page)) this.scrollers[page].frame(isOnList ? this.beyond : 0, list.range, now);
    // Nothing that's going past can be stared at
    const isPassing = isOnList && this.beyond !== 0;
    const tile = at && !isPassing && aimedAt && at.y >= stareBoxOf(aimedAt).y ? aimedAt : undefined;
    const said = this.note && now <= this.note.until ? this.note.words : undefined;
    const fitted = fit && `Lenses ${fit.lensesMm} mm apart, picture ${fit.picturePercent}%`;
    const screen = page === "more" && isTestBuild() ? `Screen ${aboutScreen()}` : undefined;
    const title = page === "browse" ? this.browseSays : isAside(page) ? undefined : this.actions.title;
    const middle = said ?? fitted ?? screen ?? title;
    if (tapped) return this.choose(panels.menu.lookedAt(tapped), tiles, aimedAt, camera);
    const aim = at && hasTimeline(page) ? this.aimAt(at.x, at.y) : undefined;
    const part = aim?.part;
    if (isAside(page)) {
      if (aim || tile) this.aimedAt = now;
      const isLooking = angleBetween(this.head, this.skippedFrom) > LOOKING_FOR * DEGREES;
      if (isLooking && now - this.skippedAt > FLICK_OVER_MS) this.pointing = true;
      panels.pointer.visible = this.pointing || !!aim || !!tile;
      if (aim && page === "skipped") return this.turnTo("kept");
    }
    const names = aim?.marker?.names.join(", ");
    const frameAddress = aim?.marker?.picture;
    const markerFrame = frameAddress ? this.covers.frame(frameAddress, screening) : undefined;
    const markers = this.markerParts();
    const [time, duration] = [player.currentTime(), player.duration() || 0];

    // Not by its label: Pause becomes Play once chosen, and staring on would choose that too
    const isBrowsed = tile?.card && !tile.preview;
    const onTile = this.stare.look(
      tile && JSON.stringify(tile.action),
      now,
      tile?.repeats,
      isBrowsed ? CARD_STARE_MS : STARE_MS,
    );
    const stared = isBrowsed ? Math.max(0, onTile.progress - CARD_SEEMS_FROM) / (1 - CARD_SEEMS_FROM) : onTile.progress;
    if (isKinds(page)) this.previews.frame(this.actions.video, now);
    const coverOf = ({ picture, vr, preview }: Tile) => {
      if (preview) return this.previews.get(preview);
      return picture ? this.covers.get(picture, vr) : undefined;
    };
    const onTime = this.timeStare.look(part, now);
    const progress = Math.round(stared * PROGRESS_STEPS) / PROGRESS_STEPS;
    const drawing = JSON.stringify([
      page,
      progress,
      tiles,
      tile?.action,
      part?.toFixed(3),
      names,
      markers,
      Math.floor(time),
      duration,
      !!this.actions.sprites,
      !!markerFrame,
      middle,
      isKinds(page) && this.previews.version,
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
        tile,
        { time, duration, lookedAt: part, markers, names, sprites, picture: markerFrame, screening },
        progress,
        middle,
        coverOf,
        list && this.scrolled(page, list.range),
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
    const duration = this.actions.player.duration() || 0;
    if (part === undefined || !duration) return part === undefined ? undefined : { part };
    const marker = markerNear(this.actions.markers, part * duration, MARKER_REACH * duration);
    return marker ? { part: Math.min(1, marker.seconds / duration), marker } : { part };
  }

  /** Where the markers are on the timeline, from 0 to 1 */
  private markerParts(): number[] {
    const duration = this.actions.player.duration() || 0;
    if (!duration) return [];
    return this.actions.markers.map(({ seconds }) => seconds / duration).filter((part) => part <= 1);
  }

  /** Goes to a place on the timeline, and leaves only that showing, so the video can be seen */
  private goTo({ part, marker }: Aim): void {
    this.actions.seek(marker?.seconds ?? part * (this.actions.player.duration() || 0));
    if (this.page === "main") this.turnTo("timeline");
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
          const { current } = this.queue.known(performance.now());
          this.scrollers.queue.start((current - 1) * QUEUE_PITCH);
        }
        if (action.page === "browse" && this.browse.open(performance.now())) this.scrollers.browse.start(0);
        this.turnTo(action.page);
        return this.centre(action.page, camera);
      case "close":
        return this.close();
      case "pause":
        return actions.togglePlaying();
      case "mute":
        return actions.toggleMuted();
      case "marker":
        return say(actions.toMarker(action.direction));
      case "o":
        return void actions.toggleO().then(say);
      case "bigger":
        return showing.resize(RESIZE_STEP);
      case "smaller":
        return showing.resize(1 / RESIZE_STEP);
      case "find":
        this.scrollers.browse.start(0);
        return this.browse.change({ show: action.show }, performance.now());
      case "only":
        this.scrollers.browse.start(0);
        return this.browse.change({ [action.the]: !this.browse.wanted[action.the] }, performance.now());
      case "sort":
        this.scrollers.browse.start(0);
        return this.browse.sortBy(action.by, performance.now());
      case "watch":
        this.close();
        if (action.id !== actions.sceneId) this.browse.play(action.id);
        return;
      case "queued":
        this.close();
        return this.queue.play(action.number);
      case "depth":
        if (action.times === "match") {
          this.depth.reset();
          this.matchDepth(camera);
        } else {
          this.depth.move(action.times);
          this.setDepth();
        }
        return;
      case "level":
        this.levelWithRoom = !this.levelWithRoom;
        return;
      case "compare":
        this.close();
        this.depthTest = new DepthTest(this.head, performance.now());
        if (this.panels) this.panels.pointer.visible = true;
        return this.setDepth();
      case "lenses":
        return showing.moveLenses(action.by);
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
        return showing.recentre(this.openedFrom);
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
        this.winder = new Winder(actions.player);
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
