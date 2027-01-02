import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";

/**
 * Runs the tests that what's been changed is likely to affect: every unit test, and those in browsers for the files that
 * differ from `origin/develop`, committed or not. They're run with one Stash version's libraries, or with
 * `--all-versions` every one's. CI runs them all
 */

const VERSION = "v0.32.0";

/** The tests in browsers that each file in src matters most to */
const TESTS_FOR: Record<string, string[]> = {
  "all-videos.ts": ["stash/plugin", "stash/vr-page"],
  "android.ts": ["render/modes", "stash/plugin"],
  "browse.ts": ["render/lists", "stash/plugin"],
  "saved-filters.ts": ["render/lists", "stash/plugin"],
  "clips.ts": ["stash/plugin", "stash/vr-page"],
  "covers.ts": ["render/lists"],
  "depth.ts": ["render/menu"],
  "detect-kind.ts": ["stash/plugin"],
  "dimmer.ts": ["render/menu"],
  "display.ts": ["render/head", "render/lenses", "render/modes", "stash/plugin"],
  "draw.ts": ["render/lenses", "render/lists", "render/menu", "render/timeline"],
  "find-markers.ts": ["render/lists", "stash/plugin", "stash/vr-page"],
  "find-scenes.ts": ["render/lists", "stash/plugin", "stash/vr-page"],
  "drift-sign.ts": ["render/head"],
  "flick.ts": ["render/menu", "render/timeline"],
  "gamepad.ts": ["render/winding", "stash/plugin"],
  "guess-kind.ts": ["render/lists", "render/picture", "stash/plugin"],
  "head-tracking.ts": ["render/head", "render/menu"],
  "icons.ts": ["render/menu"],
  "keeping-up.ts": ["render/picture", "stash/plugin"],
  "lighter-stream.ts": ["render/picture", "stash/plugin"],
  "markers.ts": ["render/timeline"],
  "menu-item.ts": ["stash/vr-page"],
  "mouse-head.ts": ["stash/on-computer"],
  "one-eye.ts": ["stash/on-computer"],
  "motion-permission.ts": ["render/modes", "stash/plugin"],
  "optics.ts": ["render/lenses", "render/menu"],
  "own-page.ts": ["stash/vr-page"],
  "page-chrome.ts": ["render/modes", "stash/plugin"],
  "panel.ts": ["render/lists", "render/menu", "render/timeline"],
  "platform.ts": ["render/modes", "stash/plugin", "stash/vr-page", "stash/on-computer"],
  "picture-watch.ts": ["render/picture"],
  "play-buttons.ts": ["render/menu"],
  "play.ts": ["render/menu", "render/winding", "stash/vr-page"],
  "playable.ts": ["render/picture", "stash/plugin"],
  "plugin-api.ts": ["stash/vr-page"],
  "previews.ts": ["render/timeline"],
  "qr-code.ts": ["stash/vr-page"],
  "quaternion.ts": ["render/head", "render/menu"],
  "queue.ts": ["render/lists", "stash/plugin"],
  "rating.ts": ["stash/plugin"],
  "recentring.ts": ["render/head"],
  "resume.ts": ["stash/plugin", "stash/vr-page"],
  "scene-links.ts": ["stash/vr-page"],
  "scenes.ts": ["render/timeline", "stash/plugin"],
  "screen-taps.ts": ["render/menu"],
  "scroller.ts": ["render/lists"],
  "server-speed.ts": ["render/picture"],
  "settings.ts": ["render/lenses", "render/modes", "stash/plugin"],
  "shapes.ts": ["render/picture"],
  "shuffle.ts": ["stash/vr-page"],
  "spinner.ts": ["render/picture"],
  "start-cover.ts": ["stash/vr-page"],
  "still-view.ts": ["render/lists", "render/winding"],
  "storage.ts": ["render/lenses", "render/picture"],
  "styles.css": ["render/head", "render/modes", "stash/plugin", "stash/vr-page"],
  "test-builds.ts": ["stash/plugin", "stash/vr-page", "stash/on-computer"],
  "turned-picture.ts": ["render/head", "stash/plugin"],
  "video-actions.ts": ["render/menu", "render/timeline", "render/winding", "stash/plugin"],
  "viewers.ts": ["render/lenses"],
  "vr-button.ts": ["render/modes", "stash/plugin"],
  "vr-kind.ts": ["render/modes", "render/picture", "stash/plugin"],
  "vr-page.ts": ["stash/vr-page", "stash/on-computer"],
  "waiting.ts": ["render/picture"],
  "winder.ts": ["render/winding"],
  "zoom.ts": ["render/picture"],
};

/** Those that matter to all of them */
const MATTERS_TO_ALL = [
  "do-nothing.ts",
  "head-controls.ts",
  "main.ts",
  "menu.ts",
  "player-session.ts",
  "render-fixes.ts",
  "three-parts.ts",
  "vr-internals.ts",
];

const inBrowsers = ["render", "stash"].flatMap((kind) =>
  readdirSync(`tests/${kind}`)
    .filter((file) => file.endsWith(".test.ts"))
    .map((file) => `${kind}/${file.replace(".test.ts", "")}`),
);

function testsFor(file: string): string[] {
  const [, folder, name = ""] = /^(src|tests\/render|tests\/stash|public)\/(.*)$/.exec(file) ?? [];
  if (!folder) return /^(package\.json|yarn\.lock|vite\.config\.ts|playwright.*)$/.test(file) ? inBrowsers : [];
  if (folder === "public") return inBrowsers.filter((test) => test.startsWith("stash/"));
  if (folder === "src") return TESTS_FOR[name] ?? inBrowsers;
  const kind = folder.replace("tests/", "");
  if (name.endsWith(".test.ts")) return [`${kind}/${name.replace(".test.ts", "")}`];
  // The tests in Stash use the others' helpers too
  return inBrowsers.filter((test) => kind === "render" || test.startsWith(kind));
}

const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8" }).split("\n").filter(Boolean);

function run(command: string, ...args: string[]): void {
  console.log(`\n$ ${[command, ...args].join(" ")}`);
  const { status } = spawnSync(command, args, { stdio: "inherit" });
  if (status !== 0) process.exit(status ?? 1);
}

const wrong = [...Object.entries(TESTS_FOR), ...MATTERS_TO_ALL.map((file) => [file, []] as const)].filter(
  ([file, tests]) => !existsSync(`src/${file}`) || tests.some((test) => !inBrowsers.includes(test)),
);
if (wrong.length) throw new Error(`Out of date in scripts/test-changed.ts: ${wrong.map(([file]) => file).join(", ")}`);

const unlisted = readdirSync("src").filter(
  (file) => !(file.endsWith(".d.ts") || file in TESTS_FOR || MATTERS_TO_ALL.includes(file)),
);
if (unlisted.length) {
  console.warn(`Not in scripts/test-changed.ts, so a change to it runs every test in browsers: ${unlisted.join(", ")}`);
}

const [base = "HEAD"] = git("merge-base", "HEAD", "origin/develop");
const changed = [...git("diff", "--name-only", base), ...git("ls-files", "--others", "--exclude-standard")];
const affected = new Set(changed.flatMap(testsFor));
const wanted = inBrowsers.filter((test) => affected.has(test));
console.log(wanted.length ? `In browsers: ${wanted.join(", ")}` : "Nothing that's changed needs testing in browsers");

const allVersions = process.argv.includes("--all-versions");
run("yarn", "-s", "vitest", "run", "--reporter=dot");
if (wanted.length) run("yarn", "-s", "vite", "build", "--logLevel=warn");
for (const [kind, project, config] of [
  ["render", `*stash-${VERSION}`, "playwright.config.ts"],
  ["stash", `*${VERSION}`, "playwright.stash.config.ts"],
] as const) {
  const files = wanted.filter((test) => test.startsWith(`${kind}/`)).map((test) => `tests/${test}.test.ts`);
  if (!files.length) continue;
  run(
    "yarn",
    "-s",
    "playwright",
    "test",
    "--config",
    config,
    ...(allVersions ? [] : [`--project=${project}`]),
    ...files,
  );
}
