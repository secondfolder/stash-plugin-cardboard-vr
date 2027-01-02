import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { withStash } from "../tests/stash/stash.ts";

/**
 * Adds the VR page to the Home Screen of an iPhone simulator, opens it from there, and goes into Cardboard mode. It fails
 * if that isn't Stash VR or its status bar isn't black, and leaves pictures of each step to look at. Playwright can't do
 * any of that.
 *
 * It uses a new simulator and a new Stash, which are gone afterwards. Needs Xcode, an iOS simulator and Docker
 */

const IMAGE = "stashapp/stash:v0.32.0";
const PROJECT = path.join(import.meta.dirname, "home-screen/HomeScreen.xcodeproj");
const PICTURES = path.resolve("test-results/home-screen");

type Runtime = {
  isAvailable: boolean;
  version: string;
  identifier: string;
  supportedDeviceTypes: { name: string; identifier: string }[];
};

const simctl = (...args: string[]) => execFileSync("xcrun", ["simctl", ...args], { encoding: "utf8" }).trim();
const byNumber = new Intl.Collator("en", { numeric: true }).compare;

/** The newest iPhone there is, with the newest iOS */
function makeSimulator(): string {
  const { runtimes } = JSON.parse(simctl("list", "--json", "runtimes", "iOS")) as { runtimes: Runtime[] };
  const runtime = runtimes
    .filter(({ isAvailable }) => isAvailable)
    .toSorted((a, b) => byNumber(a.version, b.version))
    .at(-1);
  const phone = runtime?.supportedDeviceTypes
    .filter(({ name }) => /^iPhone \d+ Pro$/.test(name))
    .toSorted((a, b) => byNumber(a.name, b.name))
    .at(-1);
  if (!runtime || !phone) throw new Error("There's no iOS simulator. Add one in Xcode's settings, under Components");
  console.warn(`${phone.name}, iOS ${runtime.version}`);
  return simctl("create", "Cardboard VR's Home Screen", phone.identifier, runtime.identifier);
}

const derived = mkdtempSync(path.join(tmpdir(), "cardboard-vr-home-screen-"));
const simulator = makeSimulator();
rmSync(PICTURES, { recursive: true, force: true });
mkdirSync(PICTURES, { recursive: true });
try {
  simctl("boot", simulator);
  await withStash(IMAGE, async ({ url }) => {
    const xcodebuild = (...args: string[]) => {
      const options = ["-project", PROJECT, "-scheme", "HomeScreen", "-derivedDataPath", derived];
      const { status, stdout } = spawnSync("xcodebuild", [...args, ...options, "-destination", `id=${simulator}`], {
        encoding: "utf8",
        maxBuffer: 2 ** 28,
        stdio: ["ignore", "pipe", "pipe"],
        // It hands those on to the tests without the start of their names
        env: { ...process.env, TEST_RUNNER_OUT: PICTURES, TEST_RUNNER_VR_PAGE: `${url}/vr` },
      });
      // It says a great deal besides
      const told = stdout.split("\n").filter((line) => /error:|^Test Case .*(passed|failed)/.test(line));
      console.warn(told.join("\n") || `${args[0]}: ${status === 0 ? "done" : "failed"}`);
      return status === 0;
    };
    const passed = xcodebuild("build-for-testing") && xcodebuild("test-without-building");
    if (!passed) process.exitCode = 1;
  });
} finally {
  // Deleting it also shuts it down
  simctl("delete", simulator);
  rmSync(derived, { recursive: true, force: true });
}
console.warn(`${process.exitCode ? "It failed" : "All as it should be"}. Pictures: ${PICTURES}`);
