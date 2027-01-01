/** Puts app-icon.svg in the files for the Home Screen, as pictures written into them. Run it after changing the icon */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";

const svg = readFileSync(path.join(import.meta.dirname, "app-icon.svg"), "utf8");
const assets = path.join(import.meta.dirname, "../public/assets");

const browser = await chromium.launch();
async function draw(size: number): Promise<string> {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>body { margin: 0 } svg { display: block }</style>${svg}`);
  return `data:image/png;base64,${(await page.screenshot()).toString("base64")}`;
}

const manifestFile = path.join(assets, "app.json");
const manifest = JSON.parse(readFileSync(manifestFile, "utf8"));
manifest.icons = [];
for (const size of [192, 512]) {
  manifest.icons.push({ src: await draw(size), sizes: `${size}x${size}`, type: "image/png", purpose: "any maskable" });
}
writeFileSync(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);

const installFile = path.join(assets, "install.html");
const picture = await draw(180);
writeFileSync(installFile, readFileSync(installFile, "utf8").replace(/data:image\/png;base64,[\w+/=]+/g, picture));
await browser.close();
