import { execFile } from "node:child_process";
import { cp, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { test as base, expect, type Page } from "@playwright/test";

const run = promisify(execFile);
const ROOT = path.resolve(import.meta.dirname, "../..");
const VR_TAG = "VR";

export type StashOptions = {
  image: string;
  /**
   * Different in each file of tests, which gets each its own browser and Stash. After about ten of these, WebKit stops
   * opening pages at all, whatever they are
   */
  file: string;
};
export type Stash = {
  url: string;
  sceneId: string;
  stereoId: string;
  ordinaryId: string;
  generateSprites(): Promise<void>;
  configure(settings: object): Promise<void>;
  gql: Gql;
};

type Gql = <T>(query: string, variables?: object) => Promise<T>;

async function until<T>(what: string, check: () => Promise<T | undefined | false>): Promise<T> {
  const giveUpAt = Date.now() + 300_000;
  while (Date.now() < giveUpAt) {
    const result = await check().catch(() => undefined);
    if (result) return result;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(`Timed out waiting for ${what}`);
}

/** Sets up a new Stash with two VR scenes, and one that isn't */
async function prepare(gql: Gql): Promise<{ sceneId: string; stereoId: string; ordinaryId: string }> {
  await gql(`mutation { setup(input: {
    configLocation: "/root/.stash/config.yml", stashes: [{ path: "/media", excludeVideo: false, excludeImage: true }],
    databaseFile: "/root/.stash/go.sqlite", generatedLocation: "/root/.stash/generated",
    cacheLocation: "/root/.stash/cache", storeBlobsInDatabase: true, blobsLocation: "/root/.stash/blobs"
  }) }`);
  // Otherwise a new Stash shows its release notes over every page
  await gql(`mutation { configureUISetting(key: "lastNoteSeen", value: 99999999) }`);
  // It would save how far each video's been watched, 10 seconds in. Going to another page just then is an error in the page
  await gql('mutation { configureUISetting(key: "trackActivity", value: false) }');
  await gql(`mutation { configureUISetting(key: "vrTag", value: "${VR_TAG}") }`);
  await gql("mutation { metadataScan(input: {}) }");
  const scenes = await until("the scenes", async () => {
    type Found = { findScenes: { scenes: { id: string; files: { basename: string }[] }[] } };
    const { findScenes } = await gql<Found>("{ findScenes { scenes { id files { basename } } } }");
    return findScenes.scenes.length === 3 && findScenes.scenes;
  });
  const idOf = (name: string) => scenes.find(({ files }) => files[0]?.basename === name)?.id ?? "";
  const { tagCreate } = await gql<{ tagCreate: { id: string } }>(
    `mutation { tagCreate(input: { name: "${VR_TAG}" }) { id } }`,
  );
  for (const id of [idOf("pattern.webm"), idOf("stereo.webm")]) {
    await gql("mutation ($input: SceneUpdateInput!) { sceneUpdate(input: $input) { id } }", {
      input: { id, tag_ids: [tagCreate.id] },
    });
  }
  return { sceneId: idOf("pattern.webm"), stereoId: idOf("stereo.webm"), ordinaryId: idOf("ordinary.webm") };
}

export const test = base.extend<object, StashOptions & { stash: Stash }>({
  image: ["", { option: true, scope: "worker" }],
  file: ["", { option: true, scope: "worker" }],
  stash: [
    async ({ image }, use) => {
      const media = await mkdtemp(path.join(tmpdir(), "cardboard-vr-media-"));
      await mkdir(media, { recursive: true });
      for (const name of ["pattern.webm", "stereo.webm", "ordinary.webm"]) {
        await cp(path.join(ROOT, "tests/assets", name), path.join(media, name));
      }
      const plugin = `${path.join(ROOT, "dist")}:/root/.stash/plugins/cardboard-vr:ro`;
      const { stdout } = await run("docker", [
        ...["run", "--detach", "--rm", "--publish", "127.0.0.1::9999"],
        ...["--volume", `${media}:/media:ro`, "--volume", plugin, image],
      ]);
      const container = stdout.trim();
      try {
        const { stdout: address } = await run("docker", ["port", container, "9999/tcp"]);
        // localhost rather than 127.0.0.1, as browsers count it as secure
        const url = `http://localhost:${address.trim().split(":").at(-1)}`;
        const gql: Gql = async (query, variables) => {
          const response = await fetch(`${url}/graphql`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ query, variables }),
          });
          const { data, errors } = await response.json();
          if (errors?.length) throw new Error(errors[0].message);
          return data;
        };
        await until("Stash to start", async () => gql("{ systemStatus { status } }"));
        const ids = await prepare(gql);
        const { stereoId } = ids;
        const configure = async (settings: object) => {
          await gql(`mutation ($input: Map!) { configurePlugin(plugin_id: "cardboard-vr", input: $input) }`, {
            input: settings,
          });
        };
        const generateSprites = async () => {
          await gql(`mutation { metadataGenerate(input: { sprites: true, sceneIDs: ["${stereoId}"] }) }`);
          await until("the sprites", async () => {
            const { findScene } = await gql<{ findScene: { paths: { sprite: string } } }>(
              `{ findScene(id: ${stereoId}) { paths { sprite } } }`,
            );
            return (await fetch(new URL(new URL(findScene.paths.sprite).pathname, url))).ok;
          });
        };
        await use({ url, ...ids, generateSprites, configure, gql });
      } finally {
        await run("docker", ["stop", "--time", "2", container]);
        await rm(media, { recursive: true, force: true });
      }
    },
    { scope: "worker", timeout: 600_000 },
  ],
});

/** Whether it's playing, or has got to its end, as the videos are only seconds long and a busy computer can be slower */
export const hasPlayed = (page: Page) => page.evaluate(() => !window.player.paused() || window.player.ended());

/** Has the page's time go by until it loads itself again */
export async function untilReloaded(page: Page): Promise<void> {
  let reloaded = false;
  page.once("load", () => {
    reloaded = true;
  });
  // It goes away in the middle of this
  const wait = () => page.evaluate(() => window.pageClock.passTime(1000)).catch(() => undefined);
  await expect
    .poll(
      async () => {
        if (!reloaded) await wait();
        return reloaded;
      },
      { intervals: [50] },
    )
    .toBe(true);
}

/** Finds the player, once there is one */
export async function findPlayer(page: Page): Promise<void> {
  await page.locator(".vjs-vr-selector").waitFor({ state: "attached" });
  await page.evaluate(() => {
    window.player = (document.getElementById("VideoJsPlayer") as unknown as { player: Window["player"] }).player;
  });
}
export const sceneIn = (page: Page) =>
  page.evaluate(() => /scene\/(\d+)/.exec(document.querySelector("video")?.currentSrc ?? "")?.[1]);
export const tapVrButton = (page: Page) =>
  page.evaluate(() => {
    window.player.muted(true);
    document.querySelector<HTMLElement>(".vjs-vr-selector > button")?.click();
  });

export { expect };
