import { storage } from "./storage.ts";

const KEY = "cardboard-vr-server-speed";
/** It may only have been busy, or have been given a graphics chip since */
const KEPT_MS = 3_600_000;

/** What the server turned out to manage when it couldn't keep up, for starting the next video with something easier */
export const serverSpeed = {
  /** @param managed From `managedWith` */
  remember(managed: number): void {
    storage.set(KEY, `${managed.toFixed(3)} ${Date.now()}`);
  },
  get managed(): number | undefined {
    const [managed, at] = (storage.get(KEY) ?? "").split(" ").map(Number);
    return managed && at && Math.abs(Date.now() - at) < KEPT_MS ? managed : undefined;
  },
};
