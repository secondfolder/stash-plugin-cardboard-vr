/** Installs dist/ in a test Stash, the way a release would be: Stash downloads it, from this computer */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { networkInterfaces, tmpdir } from "node:os";
import path from "node:path";

const ID = "cardboard-vr";
/** Always the same, as Stash remembers where a plugin came from */
const PORT = 8897;

const stash = process.env.STASH_TEST_URL;
if (!stash) throw new Error("Set STASH_TEST_URL in .env");
const address = Object.values(networkInterfaces())
  .flat()
  .find((network) => network?.family === "IPv4" && !network.internal)?.address;
if (!address) throw new Error("This computer isn't on a network");

async function gql<T>(query: string, variables: object = {}): Promise<T> {
  const response = await fetch(new URL("/graphql", stash), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  const { data, errors } = await response.json();
  if (errors?.length) throw new Error(errors[0].message);
  return data;
}

const commit = execFileSync("git", ["rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim();
/** Whether there's more in the build than is in that commit */
const isChanged = !!execFileSync(
  "git",
  ["status", "--porcelain", "--", "src", "public", "package.json", "vite.config.ts"],
  {
    encoding: "utf8",
  },
).trim();
const now = new Date().toISOString();
const version = `0.0.0-dev.${now.replace(/\D/g, "").slice(0, 14)}.${commit}${isChanged ? ".uncommitted" : ""}`;

const folder = mkdtempSync(path.join(tmpdir(), "cardboard-vr-push-"));
execFileSync("cp", ["-R", "dist/", folder]);
const manifest = path.join(folder, `${ID}.yml`);
writeFileSync(manifest, readFileSync(manifest, "utf8").replace(/^version: .*$/m, `version: ${version}`));
execFileSync("zip", ["-qr", "plugin.zip", "."], { cwd: folder });
const zip = readFileSync(path.join(folder, "plugin.zip"));
rmSync(folder, { recursive: true });

const index = `- id: ${ID}
  name: Cardboard VR
  version: ${version}
  date: ${now.slice(0, 19).replace("T", " ")}
  path: plugin.zip
  sha256: ${createHash("sha256").update(zip).digest("hex")}
`;
const server = createServer(({ url }, response) => {
  if (url === "/index.yml") response.end(index);
  else if (url === "/plugin.zip") response.end(zip);
  else response.writeHead(404).end();
});
await new Promise<void>((resolve, reject) => server.on("error", reject).listen(PORT, address, resolve));

try {
  const packages = [{ id: ID, sourceURL: `http://${address}:${PORT}/index.yml` }];
  const { installPackages: id } = await gql<{ installPackages: string }>(
    "mutation ($packages: [PackageSpecInput!]!) { installPackages(type: Plugin, packages: $packages) }",
    { packages },
  );
  const giveUpAt = Date.now() + 60_000;
  let installed: string | undefined;
  while (installed !== version) {
    if (Date.now() > giveUpAt) throw new Error(`Stash still has ${installed ?? "no version"} (job ${id}). See its log`);
    await new Promise((resolve) => setTimeout(resolve, 500));
    const { plugins } = await gql<{ plugins: { id: string; version: string }[] }>("{ plugins { id version } }");
    installed = plugins.find((plugin) => plugin.id === ID)?.version;
  }
  console.log(`${stash} now has ${ID} ${version}`);
} finally {
  server.close();
  server.closeAllConnections();
}
