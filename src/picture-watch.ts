/** A picture that's working has changed by now, or the browser's said that there's another */
const MISSING_MS = 3000;
/** If it's not known whether the browser would say so, it may only be a dark part of the video until now */
const BLACK_MS = 10_000;
/** Firefox on a Mac draws nothing as not quite black: red and blue were 2 */
const DARKEST = 8;
/** How often to look at what's there */
const LOOK_MS = 1000;
/** With no frames for this long there's no telling whether anything was shown meanwhile */
const GAP_MS = 1000;
/** How far the clock has to have gone on by then, in seconds, for it to be playing at all */
const MOVED_S = 1;

/** Browsers can stop saying when there's a new picture soon after the video's been hidden, so this is only sure later */
const TELLS_MS = 2000;

/** What the video shows, small. It's empty if that's nothing or all black, and undefined if there's no telling */
function pictureIn(video: HTMLVideoElement): string | undefined {
  const canvas = document.createElement("canvas");
  Object.assign(canvas, { width: 32, height: 16 });
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return undefined;
  try {
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    return data.some((value, i) => value > DARKEST && i % 4 < 3) ? data.join() : "";
  } catch {
    // It's from somewhere that doesn't let its pictures be read
    return undefined;
  }
}

/**
 * Notices a video that plays with no picture since it was loaded or last went somewhere else. What browsers
 * say about that can't be counted on, so it also looks at the picture. See docs/vr-internals.md
 */
export class PictureWatch {
  private video?: HTMLVideoElement | null;
  /** Since it was loaded or sent somewhere. Another object each time, so what's asked for before that doesn't count */
  private jump = { hasPicture: false, isAsked: false };
  private isMissing = false;
  private began?: { at: number; time: number; looked: number; picture?: string };
  private last = 0;
  private started = 0;
  /** Whether this browser says when there's a new picture, even in Cardboard mode */
  private tells = false;

  constructor(private readonly look = pictureIn) {}

  /** Call for every frame. Returns whether it's playing with no picture */
  frame(video: HTMLVideoElement | null, now: number): boolean {
    const isGap = now - this.last > GAP_MS;
    this.last = now;
    if (video !== this.video) {
      this.started = now;
      this.tells = false;
    }
    if (!video?.requestVideoFrameCallback || video !== this.video || video.seeking || !video.readyState) {
      this.video = video;
      this.jump = { hasPicture: false, isAsked: false };
      this.isMissing = false;
      this.began = undefined;
      return false;
    }
    if (this.jump.hasPicture) return false;
    if (this.isMissing) return true;
    const { paused, ended, error, readyState, videoWidth, currentTime: time } = video;
    const isPlaying = !paused && !ended && !error && videoWidth && readyState >= HTMLMediaElement.HAVE_FUTURE_DATA;
    if (!isPlaying || isGap) {
      this.began = undefined;
      return false;
    }
    this.askForPicture(video);
    this.began ??= { at: now, time, looked: now };
    const { began } = this;
    if (now - began.looked < LOOK_MS) return false;
    began.looked = now;
    const picture = this.look(video);
    began.picture ??= picture;
    if (picture === undefined || picture !== began.picture) {
      // It's only that the browser doesn't say when there's another, or there's no telling
      this.jump.hasPicture = true;
      return false;
    }
    if (now - began.at < (this.tells ? MISSING_MS : BLACK_MS)) return false;
    if (time - began.time < MOVED_S) this.began = undefined;
    else this.isMissing = this.tells || !picture;
    return this.isMissing;
  }

  private askForPicture(video: HTMLVideoElement): void {
    const { jump } = this;
    if (jump.isAsked) return;
    jump.isAsked = true;
    const shown = () => {
      if (this.video !== video) return;
      jump.hasPicture = true;
      this.tells ||= this.last - this.started >= TELLS_MS;
      if (!this.tells) video.requestVideoFrameCallback(shown);
    };
    video.requestVideoFrameCallback(shown);
  }
}
