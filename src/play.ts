import { doNothing } from "./do-nothing.ts";

/** What it needs of a player */
type Playable = { play(): Promise<void> | undefined; paused(): boolean };

/** Those whose browser wouldn't let them play without a tap, the last time they were asked to */
const refused = new WeakSet<Playable>();

/** Plays it. If the browser refuses, `needsTap` says so, for the viewer to be told */
export function play(player: Playable): void {
  player.play()?.then(
    () => refused.delete(player),
    // Others are about the video, or from something else being played or paused meanwhile
    (error) => (error?.name === "NotAllowedError" ? refused.add(player) : doNothing()),
  );
}

/** Whether it's waiting for a tap to play */
export const needsTap = (player: Playable): boolean => refused.has(player) && player.paused();
