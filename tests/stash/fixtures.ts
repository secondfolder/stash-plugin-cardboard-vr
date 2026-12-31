import { execFile } from "node:child_process";
import { cp, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { test as base, expect } from "@playwright/test";

const run = promisify(execFile);
const ROOT = path.resolve(import.meta.dirname, "../..");
const VR_TAG = "VR";

export type StashOptions = { image: string };
export type Stash = { url: string; sceneId: string };

type Gql = <T>(query: string, variables?: object) => Promise<T>;

async function until<T>(what: string, check: () => Promise<T | undefined | false>): Promise<T> {
  const giveUpAt = Date.now() + 90_000;
  while (Date.now() < giveUpAt) {
    const result = await check().catch(() => undefined);
    if (result) return result;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(`Timed out waiting for ${what}`);
}

/** Sets up a new Stash with one VR scene */
async function prepare(gql: Gql): Promise<string> {
  await gql(`mutation { setup(input: {
    configLocation: "/root/.stash/config.yml", stashes: [{ path: "/media", excludeVideo: false, excludeImage: true }],
    databaseFile: "/root/.stash/go.sqlite", generatedLocation: "/root/.stash/generated",
    cacheLocation: "/root/.stash/cache", storeBlobsInDatabase: true, blobsLocation: "/root/.stash/blobs"
  }) }`);
  // Otherwise a new Stash shows its release notes over every page
  await gql(`mutation { configureUISetting(key: "lastNoteSeen", value: 99999999) }`);
  await gql(`mutation { configureUISetting(key: "vrTag", value: "${VR_TAG}") }`);
  await gql(`mutation { metadataScan(input: {}) }`);
  const sceneId = await until("the scene", async () => {
    const { findScenes } = await gql<{ findScenes: { scenes: { id: string }[] } }>("{ findScenes { scenes { id } } }");
    return findScenes.scenes[0]?.id;
  });
  const { tagCreate } = await gql<{ tagCreate: { id: string } }>(
    `mutation { tagCreate(input: { name: "${VR_TAG}" }) { id } }`,
  );
  await gql("mutation ($input: SceneUpdateInput!) { sceneUpdate(input: $input) { id } }", {
    input: { id: sceneId, tag_ids: [tagCreate.id] },
  });
  return sceneId;
}

export const test = base.extend<object, StashOptions & { stash: Stash }>({
  image: ["", { option: true, scope: "worker" }],
  stash: [
    async ({ image }, use) => {
      const media = await mkdtemp(path.join(tmpdir(), "cardboard-vr-media-"));
      await mkdir(media, { recursive: true });
      await cp(path.join(ROOT, "tests/assets/pattern.webm"), path.join(media, "pattern.webm"));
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
        await use({ url, sceneId: await prepare(gql) });
      } finally {
        await run("docker", ["stop", "--time", "2", container]);
        await rm(media, { recursive: true, force: true });
      }
    },
    { scope: "worker", timeout: 240_000 },
  ],
});

export { expect };
