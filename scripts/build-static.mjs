import { copyFile, cp, mkdir, rm, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const DIST = join(ROOT, "dist");

const FILES = [
  "index.html",
  "styles.css",
  "manifest.webmanifest",
  "sw.js",
  "js/app.js",
  "js/engine.js",
  "cloudflare/_headers",
];

const DIRECTORIES = ["fonts", "icons", "screenshots"];

async function assertFile(path) {
  const info = await stat(path);
  if (!info.isFile()) throw new Error(`Expected a file: ${path}`);
}

await rm(DIST, { recursive: true, force: true });
await mkdir(DIST, { recursive: true });

for (const relativePath of FILES) {
  const source = join(ROOT, relativePath);
  await assertFile(source);

  const targetRelative = relativePath === "cloudflare/_headers" ? "_headers" : relativePath;
  const target = join(DIST, targetRelative);
  await mkdir(dirname(target), { recursive: true });
  await copyFile(source, target);
}

for (const directory of DIRECTORIES) {
  const source = join(ROOT, directory);
  const info = await stat(source);
  if (!info.isDirectory()) throw new Error(`Expected a directory: ${source}`);
  await cp(source, join(DIST, directory), { recursive: true });
}

console.log(`Cloudflare static build ready at ${DIST}`);
console.log(`Files: ${FILES.length} files + ${DIRECTORIES.length} directories`);
