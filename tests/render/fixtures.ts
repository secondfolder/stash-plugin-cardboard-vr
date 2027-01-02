import {
  type Browser,
  type BrowserContext,
  test as base,
  expect,
  type Page,
  type PlaywrightWorkerArgs,
  type PlaywrightWorkerOptions,
  type WorkerFixture,
} from "@playwright/test";
import { PNG } from "pngjs";
import {
  type Box,
  sizeOf,
  stareBoxOf,
  type Page as MenuPage,
  type Status,
  TIMELINE,
  tilesFor,
} from "../../src/menu.ts";
import { installPageClock } from "./page-clock.ts";
import { serveRepo } from "./server.ts";

/** The libraries each Stash version ships */
export type Libraries = { videoJs: string; videoJsVr: string };

export interface TestPlayer {
  el(): Element;
  on(event: string, listener: () => void): void;
  vr(): {
    vrDisplay: {
      isPresenting: boolean;
      exitPresent(): Promise<void>;
      layer_: { source: HTMLCanvasElement } | null;
      poseSensor_: { getOrientation(): ArrayLike<number> };
      deviceInfo_: {
        viewer: { id: string; interLensDistance: number; baselineLensDistance: number; screenLensDistance: number };
        distortion: { distortInverse(radius: number): number };
        device: { widthMeters: number; heightMeters: number; bevelMeters: number };
      };
      viewerSelector_: { show(root: Element): void; dialog: HTMLElement };
    };
    renderedCanvas: HTMLCanvasElement;
    camera: { quaternion: { x: number; y: number; z: number; w: number } };
    controls3d: unknown;
    currentProjection_: string;
    setProjection(projection: string): void;
    init(): void;
  };
  src(source: { src: string; type: string }): void;
  muted(muted?: boolean): boolean;
  loop(loop: boolean): void;
  play(): Promise<void>;
  paused(): boolean;
  ended(): boolean;
  currentTime(): number;
  playbackRate(): number;
  dispose(): void;
  readyState(): number;
  options(options: object): void;
  userActive(active: boolean): void;
}

declare global {
  interface Window {
    videojs(element: Element, options: object): TestPlayer;
    /** The player being tested */
    player: TestPlayer;
    /** See `installPageClock` */
    pageClock: {
      /** Goes through this much of the page's time at once, and holds it there. `beforeEach` is done before each frame */
      passTime(ms: number, beforeEach?: () => void): Promise<void>;
      /** The same, no faster than a clock does */
      passRealTime(ms: number): Promise<void>;
      /** Draws what there is now */
      drawNow(): Promise<void>;
    };
    /** On Android, whether the page may have fullscreen */
    allowFullscreen?: boolean;
  }
}

/** What Chrome says when the page may not have fullscreen */
const REFUSED = "Permissions check failed";

/** Chrome poses as itself on Android, and WebKit as Safari on an iPhone */
export const isAndroid = (page: Page) => page.context().browser()?.browserType().name() === "chromium";

/** Makes the page look like a phone's to the VR library. The user agent has to as well: see the Playwright configs */
export async function poseAsPhone(page: Page, platform = isAndroid(page) ? "Android" : "iPhone"): Promise<void> {
  await page.addInitScript(() => {
    // The display has a hidden video for keeping the screen on, which isn't loaded here. It's an MP4, and with one of those
    // around, WebKit counts the frames that videos show, on a thread so unimportant that a busy computer can leave it waiting
    // for half a minute. If that's while it holds a certain lock, nothing at all can be drawn until then
    const { setAttribute } = Element.prototype;
    Element.prototype.setAttribute = function (name, value) {
      const keepsScreenOn = this instanceof HTMLVideoElement && name === "src" && value.startsWith("data:video/mp4");
      if (!keepsScreenOn) return setAttribute.call(this, name, value);
      this.play = () => Promise.resolve();
    };
  });
  await page.addInitScript(installPageClock);
  drawBeforePictures(page);
  // Neither browser says the page is on its side when only its size is
  await page.addInitScript(() => {
    Object.defineProperty(window, "orientation", {
      get: () => (innerWidth > innerHeight ? 90 : 0),
      configurable: true,
    });
  });
  if (platform === "Android") {
    // Chrome there can show VR by itself, which the libraries then look for instead of the Cardboard display
    await page.addInitScript((refused) => {
      // A computer has no sensors, and Chrome says so with an event that has nothing in it. Phones don't get those
      const ignore = (event: Event) => event.isTrusted && event.stopImmediatePropagation();
      window.addEventListener("devicemotion", ignore);
      Object.defineProperty(DeviceMotionEvent, "requestPermission", { value: async () => "granted" });
      const xr = { isSessionSupported: async (mode: string) => mode === "immersive-vr" };
      Object.defineProperty(navigator, "xr", { value: xr, configurable: true });
      // As if the tap was too long ago, as it is when Cardboard mode goes on to the next video. And there's no resizing the
      // page once it's allowed
      const { requestFullscreen } = Element.prototype;
      Element.prototype.requestFullscreen = function (options) {
        if (window.allowFullscreen) return requestFullscreen.call(this, options);
        return Promise.reject(new TypeError(refused));
      };
    }, REFUSED);
    return;
  }
  await page.addInitScript((platform) => {
    Object.defineProperty(navigator, "platform", { get: () => platform, configurable: true });
    // iPhones have neither WebXR nor fullscreen for page elements. With them, the libraries take other paths.
    // Set to undefined, as WebKit brings a deleted one back
    const remove = (prototype: object, names: string[]) => {
      for (const name of names) Object.defineProperty(prototype, name, { value: undefined, configurable: true });
    };
    remove(Navigator.prototype, ["xr"]);
    remove(Element.prototype, ["requestFullscreen", "webkitRequestFullscreen", "webkitRequestFullScreen"]);
    remove(Document.prototype, ["exitFullscreen", "webkitExitFullscreen", "webkitCancelFullScreen"]);
  }, platform);
}

/** So that they show what's there now, as it's only drawn now and then otherwise */
function drawBeforePictures(page: Page): void {
  const take = page.screenshot.bind(page);
  page.screenshot = async (options) => {
    await page.evaluate(() => window.pageClock.drawNow());
    return take(options);
  };
}

/** A picture for people to look at, in `test-results`. They're only taken when asked for, with `PICTURES=1` */
export async function picture(page: Page, name: string): Promise<void> {
  if (process.env.PICTURES) await page.screenshot({ path: base.info().outputPath(`${name}.png`) });
}

export class CardboardPage {
  readonly errors: string[] = [];
  /** What Stash has saved for the plugin */
  settings: { lensDistance?: number; stayOut?: boolean; noHeadControls?: boolean } = {};
  /** One of tests/assets. None may be an MP4: see `poseAsPhone` */
  source = "pattern.webm";

  constructor(
    readonly page: Page,
    private readonly url: string,
    private readonly libraries: Libraries,
  ) {
    page.on("pageerror", ({ message }) => {
      // Stash itself also asks for it, as the page turns on its side
      if (message !== REFUSED) this.errors.push(message);
    });
  }

  async open({ plugin = true, platform = undefined as string | undefined, version = "1.0.0" } = {}): Promise<void> {
    await poseAsPhone(this.page, platform);
    await this.page.route("**/graphql", (route) =>
      route.fulfill({
        json: {
          data: {
            configuration: { plugins: { "cardboard-vr": this.settings } },
            plugins: [{ id: "cardboard-vr", version }],
          },
        },
      }),
    );
    await this.page.goto(this.url);
    // Before the player, as Stash loads it
    if (plugin) {
      const loaded = !platform && this.page.waitForResponse("**/graphql");
      await this.page.addStyleTag({ url: "/dist/cardboard-vr.css" });
      await this.page.addScriptTag({ url: "/dist/cardboard-vr.js" });
      this.settingsLoaded = loaded || undefined;
    }
    await this.page.addStyleTag({ url: `/node_modules/${this.libraries.videoJs}/dist/video-js.css` });
    await this.page.addScriptTag({ url: `/node_modules/${this.libraries.videoJs}/dist/video.js` });
    await this.page.addScriptTag({ url: `/node_modules/${this.libraries.videoJsVr}/dist/videojs-vr.js` });
    await this.addPlayer();
    await this.settingsLoaded;
  }
  private settingsLoaded?: Promise<unknown>;

  /**
   * Closes the page, for the same in a new one. Use it instead of opening a page twice: after VR has been drawn in a page,
   * WebKit sometimes stops answering for good when another page that draws it is loaded in its place
   */
  async inNewPage(): Promise<CardboardPage> {
    await this.page.close();
    return new CardboardPage(await this.page.context().newPage(), this.url, this.libraries);
  }

  /** Makes a player as Stash does: the VR library first, then the VR menu the plugin looks for */
  async addPlayer(): Promise<void> {
    await this.page.evaluate(async () => {
      const page = window;
      const element = document.createElement("video-js");
      document.body.append(element);
      page.player = page.videojs(element, { controls: true, width: 640, height: 320 });
      page.player.vr();
      page.player.muted(true);
      page.player.loop(true);
      const menu = document.createElement("div");
      menu.className = "vjs-vr-selector vjs-control";
      element.querySelector(".vjs-control-bar")?.append(menu);
    });
    await this.setSource();
  }

  async setSource(): Promise<void> {
    await this.page.evaluate((source) => {
      const { player } = window;
      player.src({ src: `/tests/assets/${source}?${Math.random()}`, type: "video/webm" });
      return new Promise<void>((resolve) => {
        const check = () => (player.readyState() >= 2 ? resolve() : setTimeout(check, 20));
        void player.play();
        setTimeout(check, 50);
      });
    }, this.source);
  }

  /**
   * Has so much time go by in the page, which takes far less. However busy the computer, the page gets as many frames as it
   * would have needed.
   *
   * The clock is held after this and after moving the head, until the next of either or `poll`. Otherwise a slow
   * screenshot would be time spent staring at whatever the head was left facing
   */
  async wait(ms: number): Promise<void> {
    await this.page.evaluate((ms) => window.pageClock.passTime(ms), ms);
  }

  /** The same as `expect.poll`, with the page's clock going on for as long as it takes */
  poll<T>(read: () => T | Promise<T>) {
    let first = true;
    return expect.poll(
      async () => {
        // Whatever it's waiting for after that may take real time
        if (first) await this.wait(50);
        else await this.page.evaluate(() => window.pageClock.passRealTime(50));
        first = false;
        return read();
      },
      { intervals: [0] },
    );
  }

  picture(name: string): Promise<void> {
    return picture(this.page, name);
  }

  /** Does something that asks Stash for what includes this, and waits for the page to have the answer */
  async untilAnswered(asked: string, act: () => Promise<void>): Promise<void> {
    const answer = this.page.waitForResponse((response) => !!response.request().postData()?.includes(asked));
    await act();
    await (await answer).finished();
    await this.wait(300);
  }

  /** What Stash's VR menu does */
  async choose(projection: "180_LR" | "360" | "NONE"): Promise<void> {
    await this.page.evaluate((projection) => {
      const vr = window.player.vr();
      vr.setProjection(projection);
      vr.init();
    }, projection);
    if (projection === "NONE") return;
    await this.page.waitForFunction(() => {
      const vr = window.player.vr();
      return vr.vrDisplay && vr.controls3d;
    });
  }

  /** Chooses a kind of VR, and waits for the plugin to go into Cardboard mode by itself */
  async chooseAndEnter(projection: "180_LR" | "360"): Promise<void> {
    await this.choose(projection);
    await this.poll(() => this.presenting()).toBe(true);
  }

  /**
   * Turns the phone, by degrees left and up, once there's a display. The first time also starts its motion, as on a
   * phone
   */
  async turnHead(left: number, up = 0): Promise<void> {
    await this.page.evaluate(
      async ([left, up]) => {
        while (!window.player.vr().vrDisplay?.poseSensor_) await new Promise(requestAnimationFrame);
        const [y, x] = [(left * Math.PI) / 360, (up * Math.PI) / 360];
        const [sy, cy, sx, cx] = [Math.sin(y), Math.cos(y), Math.sin(x), Math.cos(x)];
        const q = [cy * sx, sy * cx, -sy * sx, cy * cx];
        window.player.vr().vrDisplay.poseSensor_.getOrientation = () => q;
        const motion = new Event("devicemotion");
        Object.assign(motion, {
          rotationRate: { alpha: 0, beta: 0, gamma: 0 },
          accelerationIncludingGravity: { x: 0, y: 0, z: -9.8 },
        });
        window.dispatchEvent(motion);
      },
      [left, up] as const,
    );
    await this.wait(100);
  }

  /**
   * The phone's own motion, for so long: which way is down, and how fast it's turning about each of its axes, in degrees
   * a second. x is towards its right side and y towards its top, as iPhones have it. Android's
   * gravity is the other way round
   */
  async holdPhone(down: [number, number, number], ms: number, turning: [number, number, number] = [0, 0, 0]) {
    await this.page.evaluate(
      async ({ down: [x, y, z], turning, ms }) => {
        const sign = /Android/.test(navigator.userAgent) ? -1 : 1;
        const move = ([alpha, beta, gamma]: [number, number, number]) => {
          const motion = new Event("devicemotion");
          Object.assign(motion, {
            rotationRate: { alpha, beta, gamma },
            accelerationIncludingGravity: { x: x * 9.8 * sign, y: y * 9.8 * sign, z: z * 9.8 * sign },
          });
          window.dispatchEvent(motion);
        };
        // The library takes it to have been turning ever since the last of these, however long ago that was
        move([0, 0, 0]);
        await window.pageClock.passTime(ms, () => move(turning));
      },
      { down, turning, ms },
    );
  }

  /** The page turning on its side or upright, as it does when the phone's rotation isn't locked */
  async turnPage(size: { width: number; height: number }): Promise<void> {
    await this.page.setViewportSize(size);
    await this.page.waitForFunction(({ width }) => innerWidth === width, size);
    await this.page.evaluate(() => window.dispatchEvent(new Event("orientationchange")));
  }

  /** Which way is up on the camera: [right, up] */
  async cameraUp(): Promise<[number, number]> {
    return this.page.evaluate(() => {
      const { x, y, z, w } = window.player.vr().camera.quaternion;
      return [Math.round(10 * 2 * (x * y - w * z)) / 10 + 0, Math.round(10 * (1 - 2 * (x * x + z * z))) / 10 + 0];
    });
  }

  /** Where the head was last turned to */
  private head: [number, number] = [0, 0];

  /** Moves the head smoothly through places, each [left, up] in degrees, taking so many ms to get to each */
  async moveHead(...path: { to: [number, number]; ms: number }[]): Promise<void> {
    await this.page.evaluate(
      ({ from, path }) => {
        // Worked out whenever it's asked for, so that it's never where the head was a while ago
        const start = performance.now();
        const head = (): [number, number] => {
          let [[left, up], since] = [from, performance.now() - start];
          for (const { to, ms } of path) {
            const eased = (1 - Math.cos(Math.PI * Math.min(1, since / ms))) / 2;
            [left, up] = [left + (to[0] - left) * eased, up + (to[1] - up) * eased];
            if (since < ms) break;
            since -= ms;
          }
          return [left, up];
        };
        window.player.vr().vrDisplay.poseSensor_.getOrientation = () => {
          const [y, x] = head().map((angle) => (angle * Math.PI) / 360) as [number, number];
          return [
            Math.cos(y) * Math.sin(x),
            Math.sin(y) * Math.cos(x),
            -Math.sin(y) * Math.sin(x),
            Math.cos(y) * Math.cos(x),
          ];
        };
      },
      { from: this.head, path },
    );
    await this.wait(path.reduce((total, { ms }) => total + ms, 0));
    this.head = path.at(-1)?.to ?? this.head;
  }

  /** Starts the phone's motion with the head straight ahead, and waits for the video to settle there */
  async wearHeadset(): Promise<void> {
    await this.turnHead(0);
    this.head = [0, 0];
    await this.keepStill(1400);
  }

  /** Spins the phone anticlockwise about the way it faces, which is straight ahead */
  async spinPhone(degrees: number): Promise<void> {
    await this.page.evaluate((degrees) => {
      const half = (degrees * Math.PI) / 360;
      window.player.vr().vrDisplay.poseSensor_.getOrientation = () => [0, 0, Math.sin(half), Math.cos(half)];
    }, degrees);
  }

  async flick(left: number, up = 0): Promise<void> {
    await this.moveHead({ to: [left, up], ms: 180 }, { to: [0, 0], ms: 180 }, { to: [0, 0], ms: 400 });
  }

  /**
   * Looks at one of the menu's tiles for long enough to choose it
   *
   * @param up Where the head was facing when the menu was opened, in degrees above straight ahead
   */
  async stareAt(menu: MenuPage, label: string, status: Partial<Status> = {}, ms = 1300, up = 0): Promise<void> {
    const [x, y] = this.placeOf(menu, label, { qualities: await this.qualities(), ...status });
    const degrees = (angle: number) => (angle * 180) / Math.PI;
    const to: [number, number] = [degrees(Math.atan(-x)), up + degrees(Math.atan(y / Math.hypot(x, 1)))];
    await this.moveHead({ to: [0, up], ms: 400 }, { to, ms: 500 }, { to, ms });
  }

  /** What Stash has the video in, which only its own pages have */
  private qualities(): Promise<Status["qualities"]> {
    return this.page.evaluate(() => {
      type Source = { src: string };
      const { player } = window as unknown as {
        player: {
          usingPlugin?(name: string): boolean;
          sourceSelector?(): { sources?: Source[] };
          currentSource(): Partial<Source>;
        };
      };
      const sources = (player.usingPlugin?.("sourceSelector") && player.sourceSelector?.().sources) || [];
      const LINES: Record<string, number> = { FOUR_K: 2160, FULL_HD: 1080, STANDARD_HD: 720, STANDARD: 480, LOW: 240 };
      // Stash leaves MP4s out for Safari
      const end = sources.some(({ src }) => src.includes(".mp4")) ? "mp4" : "m3u8";
      return sources
        .filter(({ src }) => new RegExp(`/stream(\\.${end})?(\\?|$)`).test(src))
        .map((stream) => {
          const lines = LINES[new URL(stream.src, location.href).searchParams.get("resolution") ?? ""];
          const isNow = stream.src === player.currentSource().src;
          return { stream, isConverted: stream.src.includes(`.${end}`), size: lines ? `${lines}p` : undefined, isNow };
        });
    });
  }

  /** How far right of the menu's middle a tile's own middle is, and how far above it, for each metre it's away */
  private placeOf(menu: MenuPage, label: string, status: Partial<Status>): [number, number] {
    // The middle of it
    if (label === "Timeline") return this.fromMiddle(TIMELINE);
    const all = {
      paused: false,
      muted: true,
      hasNext: false,
      hasPrevious: false,
      hasMarkers: false,
      nextMarker: false,
      previousMarker: false,
      addedO: false,
      ...status,
    };
    const tile = tilesFor(menu, all).find((tile) => tile.label === label);
    if (!tile) throw new Error(`The menu has no ${label}`);
    return this.fromMiddle(stareBoxOf(tile), sizeOf(menu));
  }

  private fromMiddle({ x, y, width, height }: Box, page = sizeOf("main")): [number, number] {
    // It curves around the viewer
    const unit = (page.degrees * Math.PI) / 180 / page.width;
    const angle = (x + width / 2 - page.width / 2) * unit;
    if (page.flat) return [angle, (page.height / 2 - y - height / 2) * unit];
    return [Math.tan(angle), ((page.height / 2 - y - height / 2) * unit) / Math.cos(angle)];
  }

  /** Taps one of the menu's tiles where an eye sees it, with the head facing the menu's middle */
  async tapTile(eye: "left" | "right", menu: MenuPage, label: string, status: Partial<Status> = {}): Promise<void> {
    const [right, up] = this.placeOf(menu, label, { qualities: await this.qualities(), ...status });
    const place = await this.page.evaluate(
      ({ right, up, side, flat }) => {
        const { device, viewer, distortion } = window.player.vr().vrDisplay.deviceInfo_;
        // Each eye sees it a little to the other side, and more so the nearer it is
        type Part = { visible: boolean; renderOrder: number; position: { x: number; y: number; z: number } };
        const { scene } = window.player.vr() as unknown as { scene: { traverse(look: (part: Part) => void): void } };
        let away = 1;
        scene.traverse(({ visible, renderOrder, position: { x, y, z } }) => {
          if (renderOrder === 10 && visible) away = Math.hypot(x, y, z);
        });
        const aside = (side * viewer.interLensDistance) / 2 / away;
        right -= flat ? aside : aside * Math.hypot(1, right);
        const seen = Math.hypot(right, up);
        // In metres on the screen, from the middle of the eye's lens
        const scale = (distortion.distortInverse(seen) / seen) * viewer.screenLensDistance;
        const x = (device.widthMeters + side * viewer.interLensDistance) / 2 + right * scale;
        const y = device.heightMeters - (viewer.baselineLensDistance - device.bevelMeters) - up * scale;
        return [x / device.widthMeters, y / device.heightMeters] as const;
      },
      { right, up, side: eye === "left" ? -1 : 1, flat: !!sizeOf(menu).flat },
    );
    await this.tap(...place);
  }

  /** Taps the picture so far across it and down it, from 0 to 1, as a finger does */
  async tap(x: number, y: number): Promise<void> {
    await this.page.evaluate(
      ({ x, y }) => {
        const canvas = window.player.vr().renderedCanvas;
        const { left, right, top, width, height } = canvas.getBoundingClientRect();
        const upright = innerHeight > innerWidth;
        const [clientX, clientY] = upright
          ? [right - y * width, top + x * height]
          : [left + x * width, top + y * height];
        const touch = { identifier: 1, clientX, clientY };
        for (const type of ["touchstart", "touchend"]) {
          const event = new Event(type, { bubbles: true, cancelable: true });
          const touches = type === "touchstart" ? [touch] : [];
          canvas.dispatchEvent(Object.assign(event, { touches, targetTouches: touches, changedTouches: [touch] }));
        }
      },
      { x, y },
    );
    await this.wait(100);
  }

  /** Pushes a gamepad's right stick, from -1 to 1, right and down. There's a gamepad from then on */
  async pushStick(x: number, y: number): Promise<void> {
    await this.page.evaluate(
      (axes) => {
        const pad = { connected: true, mapping: "standard", axes, buttons: [] };
        Object.defineProperty(navigator, "getGamepads", { value: () => [null, pad], configurable: true });
      },
      [0, 0, x, y],
    );
  }

  /** Goes on looking at the same place */
  async keepStill(ms: number): Promise<void> {
    await this.moveHead({ to: this.head, ms });
  }

  /** Whether the menu's there, or the timeline that's there by itself after skipping */
  async menuIsShowing(): Promise<boolean> {
    return this.page.evaluate(() => {
      type Part = { visible: boolean; renderOrder: number };
      const { scene } = window.player.vr() as unknown as { scene: { traverse(look: (part: Part) => void): void } };
      let showing = false;
      scene.traverse(({ visible, renderOrder }) => {
        // The menu's place in the order that things are drawn
        if (renderOrder === 10 && visible) showing = true;
      });
      return showing;
    });
  }

  /** How far left of the video's centre, and above it, the camera faces */
  async cameraFacing(): Promise<{ left: number; up: number }> {
    return this.page.evaluate(() => {
      const { x, y, z, w } = window.player.vr().camera.quaternion;
      const ahead = [-2 * (x * z + w * y), -2 * (y * z - w * x), 2 * (x * x + y * y) - 1] as const;
      const degrees = (angle: number) => Math.round((angle * 180) / Math.PI) + 0;
      return { left: degrees(Math.atan2(-ahead[0], -ahead[2])), up: degrees(Math.asin(ahead[1])) };
    });
  }

  /** Presses the player's Cardboard button */
  async pressCardboardButton(): Promise<void> {
    await this.page.evaluate(() => document.querySelector<HTMLElement>(".vjs-button-vr")?.click());
  }

  async enter(): Promise<void> {
    await this.pressCardboardButton();
    await this.poll(() => this.presenting()).toBe(true);
  }

  /** What the on-screen back arrow does */
  async pressBackArrow(): Promise<void> {
    await this.page.evaluate(() => window.player.vr().vrDisplay.exitPresent());
    // The display resizes the canvas for 100 ms after that. Going back in meanwhile, which nobody's that quick to do, can
    // leave it tiny
    await this.wait(150);
  }

  /** Whether the display is on, which outlives players */
  async presenting(): Promise<boolean> {
    return this.page.evaluate(async () => {
      const { getVRDisplays } = navigator as unknown as { getVRDisplays(): Promise<{ isPresenting: boolean }[]> };
      return !!(await getVRDisplays.call(navigator))[0]?.isPresenting;
    });
  }

  /** Whether the display is showing the player's own canvas, and it's in the page */
  async showingOwnCanvas(): Promise<boolean> {
    return this.page.evaluate(() => {
      const vr = window.player.vr();
      return vr.vrDisplay?.layer_?.source === vr.renderedCanvas && vr.renderedCanvas.isConnected;
    });
  }

  /** What the page looks like apart from the player, which Cardboard mode mustn't leave changed */
  async pageState(): Promise<{ viewport?: string; overflow: string; fullWindow: boolean }> {
    return this.page.evaluate(() => ({
      viewport: document.querySelector<HTMLMetaElement>('meta[name="viewport"]')?.content,
      overflow: document.documentElement.style.overflow,
      fullWindow: document.body.classList.contains("vjs-full-window"),
    }));
  }

  /** How the canvas is laid out, once the display's delayed resizing is over */
  async canvasLayout(): Promise<object> {
    await this.wait(300);
    return this.page.evaluate(() => {
      const { width, height, position, top } = window.player.vr().renderedCanvas.style;
      return { width, height, position, top };
    });
  }

  /** The colours halfway down the screen, so far across it */
  async colours(...places: number[]): Promise<string[]> {
    return this.coloursAt(...places.map((x): [number, number] => [x, 0.5]));
  }

  /** The colours so far across the screen and down it */
  async coloursAt(...places: [number, number][]): Promise<string[]> {
    const image = PNG.sync.read(await this.page.screenshot({ scale: "css" }));
    return places.map(([x, y]) => {
      const at = (Math.floor(image.height * y) * image.width + Math.floor(image.width * x)) * 4;
      const [r = 0, g = 0, b = 0] = image.data.subarray(at, at + 3);
      if (r > 120 && g < 90 && b < 90) return "red";
      if (b > 120 && r < 90 && g < 90) return "blue";
      return r + g + b < 60 ? "black" : `rgb(${r}, ${g}, ${b})`;
    });
  }

  /** How bright a grey is, so far across the screen and down it, from 0 to 255 */
  async brightness(x: number, y: number): Promise<number> {
    const { data, width, height } = PNG.sync.read(await this.page.screenshot({ scale: "css" }));
    return data[(Math.floor(height * y) * width + Math.floor(width * x)) * 4] ?? 0;
  }

  /** The colours in the middle of the screen's left and right halves */
  async eyes(): Promise<{ left?: string; right?: string }> {
    const [left, right] = await this.colours(0.25, 0.75);
    return { left, right };
  }

  async expectBothEyes(): Promise<void> {
    await this.poll(() => this.eyes()).toEqual({ left: "red", right: "blue" });
  }
}

/**
 * How many tests have the same WebKit. For every page, on a Mac it asks the system's Screen Time agent about it. If that
 * has hung, each page leaves a thread of the browser's waiting for good, and once there are as many as the Mac has cores, no
 * page in that browser can go anywhere. Starting one takes longer than most tests do, though.
 *
 * Chrome hasn't that trouble, and is best left open: on a Mac it now and then takes half a minute to close
 */
const TESTS_PER_WEBKIT = 4;

/** Gives each test a new context, in a browser that hasn't had too many */
type Browsers = { newContext(): Promise<BrowserContext> };
const browsers: WorkerFixture<Browsers, PlaywrightWorkerArgs & PlaywrightWorkerOptions> = async (
  { playwright, browserName },
  use,
) => {
  let browser: Browser | undefined;
  let tests = 0;
  await use({
    async newContext() {
      if (!browser || (browserName === "webkit" && tests % TESTS_PER_WEBKIT === 0)) {
        await browser?.close();
        browser = await playwright[browserName].launch();
      }
      tests++;
      return browser.newContext();
    },
  });
  await browser?.close();
};

/** For every test in a browser to be built on */
export const inFreshBrowsers = base.extend<object, { browsers: Browsers }>({
  browsers: [browsers, { scope: "worker" }],
  context: async ({ browsers }, use) => {
    const context = await browsers.newContext();
    await use(context);
    await context.close();
  },
});

export const test = inFreshBrowsers.extend<{ cardboard: CardboardPage }, { libraries: Libraries; site: string }>({
  libraries: [
    { videoJs: "", videoJsVr: "" },
    { option: true, scope: "worker" },
  ],
  site: [
    // biome-ignore lint/correctness/noEmptyPattern: Playwright insists on it
    async ({}, use) => {
      const { url, server } = await serveRepo();
      await use(url);
      server.closeAllConnections();
      server.close();
    },
    { scope: "worker" },
  ],
  cardboard: async ({ page, site, libraries }, use) => {
    await use(new CardboardPage(page, site, libraries));
  },
});

export { expect };
