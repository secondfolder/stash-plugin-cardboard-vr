/**
 * Runs in the page, before anything else there. It takes over the page's clocks, timers and frames, so that tests needn't
 * wait for them, and so that what happens doesn't depend on how busy the computer is.
 *
 * - The time is only what this says it is. It can be held, so that none goes by while the test itself is being slow.
 * - `passTime` has the page go through as many frames as it would have in that time, one straight after another.
 * - What the VR player draws is left out, as drawing takes far longer than all the rest, unless there's about to be a look
 *   at it: see `drawNow`. Everything but the drawing itself is still done.
 */
export function installPageClock(): void {
  /** As on a phone that shows 60 a second */
  const FRAME_MS = 1000 / 60;
  /**
   * When frames come as the browser shows them, the time goes on by no more than this with each. A busy computer can take so
   * long over one that a whole flick would go by unseen
   */
  const LONGEST_FRAME_MS = 30;
  /** Shorter timers are only for looking again soon, or for doing something after everything else. They go by real time too */
  const SHORTEST_TIMER_MS = 200;
  /** What's drawn is brought up to date this often without being asked, for the picture that's taken when a test fails */
  const DRAW_EVERY_MS = 1000;

  const real = {
    now: performance.now.bind(performance),
    frame: window.requestAnimationFrame.bind(window),
    setTimeout: window.setTimeout.bind(window),
    clearTimeout: window.clearTimeout.bind(window),
  };
  const started = Date.now() - real.now();
  let shown = real.now();
  let frameAt = shown;
  let held = false;
  performance.now = () => shown;
  Date.now = () => Math.round(started + shown);
  Object.defineProperty(Event.prototype, "timeStamp", { get: () => shown, configurable: true });

  /** What's thrown mustn't stop the rest, and has to be seen as an error in the page */
  const run = (work: () => void) => {
    try {
      work();
    } catch (error) {
      real.setTimeout(() => {
        throw error;
      });
    }
  };

  type Timer = { due: number; every?: number; real?: number; work: () => void };
  const timers = new Map<number, Timer>();
  let lastId = 1_000_000;
  const fire = (id: number) => {
    const timer = timers.get(id);
    if (!timer) return;
    real.clearTimeout(timer.real);
    if (timer.every === undefined) timers.delete(id);
    else begin(id, timer, timer.every);
    run(timer.work);
  };
  const begin = (id: number, timer: Timer, ms: number) => {
    timer.due = shown + ms;
    if (timer.every !== undefined || ms < SHORTEST_TIMER_MS) timer.real = real.setTimeout(() => fire(id), ms);
    timers.set(id, timer);
  };
  const add = (handler: TimerHandler, ms: number, args: unknown[], repeats: boolean): number => {
    const work = typeof handler === "function" ? () => handler(...args) : () => undefined;
    const wait = Math.max(0, Number(ms) || 0);
    begin(++lastId, { due: 0, work, ...(repeats && { every: Math.max(4, wait) }) }, wait);
    return lastId;
  };
  const remove = (id?: number) => {
    real.clearTimeout(timers.get(Number(id))?.real);
    timers.delete(Number(id));
  };
  window.setTimeout = ((handler: TimerHandler, ms = 0, ...args: unknown[]) =>
    add(handler, ms, args, false)) as typeof window.setTimeout;
  window.setInterval = ((handler: TimerHandler, ms = 0, ...args: unknown[]) =>
    add(handler, ms, args, true)) as typeof window.setInterval;
  window.clearTimeout = remove as typeof window.clearTimeout;
  window.clearInterval = remove as typeof window.clearInterval;

  let frames = new Map<number, FrameRequestCallback>();
  let current = frames;
  window.requestAnimationFrame = (callback) => {
    frames.set(++lastId, callback);
    return lastId;
  };
  window.cancelAnimationFrame = (id) => {
    frames.delete(id);
    current.delete(id);
  };
  const doFrame = () => {
    const due = [...timers].filter(([, timer]) => timer.due <= shown).sort(([, a], [, b]) => a.due - b.due);
    for (const [id] of due) fire(id);
    current = frames;
    frames = new Map();
    // One may cancel another
    const time = shown;
    for (const [id, callback] of current) if (current.has(id)) run(() => callback(time));
  };

  let drawing = true;
  let drawnAt = 0;
  const contexts = [window.WebGLRenderingContext, window.WebGL2RenderingContext].filter(Boolean);
  for (const { prototype } of contexts as { prototype: object }[]) {
    for (const name of ["clear", "drawArrays", "drawElements", "drawElementsInstanced", "drawArraysInstanced"]) {
      const draw = Reflect.get(prototype, name);
      if (!draw) continue;
      Object.defineProperty(prototype, name, {
        value(...args: unknown[]) {
          if (drawing) Reflect.apply(draw, this, args);
        },
      });
    }
  }

  // Giving a canvas a size empties it, even if that's the size it was
  let emptied = false;
  for (const name of ["width", "height"] as const) {
    const size = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, name);
    Object.defineProperty(HTMLCanvasElement.prototype, name, {
      ...size,
      set(this: HTMLCanvasElement, to: number) {
        size?.set?.call(this, to);
        if (this.isConnected) emptied = true;
      },
    });
  }

  // What really does take time. The page's own has to go no faster meanwhile, or it would give up on things too soon
  let waitingFor = 0;
  const whileWaiting = async <T>(work: Promise<T>): Promise<T> => {
    waitingFor++;
    try {
      return await work;
    } finally {
      // There's what comes of it to be done yet
      real.setTimeout(() => waitingFor--, 30);
    }
  };
  const { fetch } = window;
  window.fetch = (...args) => whileWaiting(fetch.apply(window, args));
  const { decode } = HTMLImageElement.prototype;
  HTMLImageElement.prototype.decode = function () {
    return whileWaiting(decode.call(this));
  };
  const isWaiting = () =>
    waitingFor > 0 ||
    [...document.querySelectorAll("video")].some(
      (video) =>
        video.seeking ||
        (video.networkState === HTMLMediaElement.NETWORK_LOADING &&
          video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA),
    );

  let passing = 0;
  let drawsWanted = 0;
  let waiters: (() => void)[] = [];
  const tick = () => {
    const now = real.now();
    if (passing === 0 || isWaiting()) {
      if (!held || passing > 0) shown += Math.min(LONGEST_FRAME_MS, now - frameAt);
      drawing = emptied || drawsWanted > 0 || now - drawnAt > DRAW_EVERY_MS;
      if (drawing) {
        drawnAt = now;
        emptied = false;
      }
      doFrame();
      drawing = false;
    }
    frameAt = now;
    const told = waiters;
    waiters = [];
    for (const tell of told) tell();
    real.frame(tick);
  };
  const shownFrame = () =>
    new Promise<void>((resolve) => {
      waiters.push(resolve);
    });
  real.frame(tick);

  const { port1, port2 } = new MessageChannel();
  let goOn: (() => void)[] = [];
  port1.onmessage = () => {
    const told = goOn;
    goOn = [];
    for (const tell of told) tell();
  };
  /** Lets everything else that's due have its turn */
  const others = () =>
    new Promise<void>((resolve) => {
      goOn.push(resolve);
      port2.postMessage(0);
    });

  window.pageClock = {
    async passTime(ms, beforeEach) {
      const until = shown + ms;
      passing++;
      try {
        do {
          if (isWaiting()) {
            beforeEach?.();
            await shownFrame();
            continue;
          }
          shown += FRAME_MS;
          beforeEach?.();
          doFrame();
          await others();
        } while (shown < until);
      } finally {
        passing--;
        held = true;
      }
    },
    async passRealTime(ms) {
      const until = shown + ms;
      held = false;
      while (shown < until) await shownFrame();
      held = true;
    },
    async drawNow() {
      drawsWanted++;
      await shownFrame();
      drawsWanted--;
      // For the browser to have shown it, and not emptied since
      for (let frame = 0; frame < 2 || emptied; frame++) await shownFrame();
    },
  };
}
