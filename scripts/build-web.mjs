// Builds the web app into web/dist, the files `npm start` serves.
//
//   npm run build                    always builds (CI, or to be sure)
//   node scripts/build-web.mjs --if-changed
//                                    what `npm start` runs: builds only when the code the web app is
//                                    made from changed since the last build, so a restart is quick
//
// "The code" is every file under web/ and shared/ (but not their node_modules or dist) and
// package-lock.json, read whole: a git pull, a branch switch or an edit changes it, a restart
// doesn't. After each build its fingerprint (a SHA-256 of those files) is written to
// web/dist/.build-fingerprint; --if-changed builds again only when it differs, or when web/dist
// isn't there.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

const root = join(import.meta.dirname, "..");
const stampFile = join(root, "web", "dist", ".build-fingerprint");
const skipped = new Set(["node_modules", "dist"]);

/** Every file under `dir`, but not in node_modules or dist, as paths from the repository root. */
function filesIn(dir) {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (skipped.has(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...filesIn(path));
    else if (entry.isFile()) found.push(path);
  }
  return found;
}

/** A fingerprint of everything the web app is built from: each file's path and contents. */
function fingerprint() {
  const files = [
    ...filesIn(join(root, "web")),
    ...filesIn(join(root, "shared")),
    join(root, "package-lock.json"),
  ]
    // The same order and the same slashes on every computer, Windows too.
    .map((path) => ({ path, name: relative(root, path).split(sep).join("/") }))
    .sort((a, b) => (a.name < b.name ? -1 : 1));
  const hash = createHash("sha256");
  for (const { path, name } of files) {
    hash.update(`${name}\0`);
    hash.update(readFileSync(path));
    hash.update("\0");
  }
  return hash.digest("hex");
}

const now = fingerprint();
if (process.argv.includes("--if-changed") && existsSync(join(root, "web", "dist", "index.html"))) {
  const last = existsSync(stampFile) ? readFileSync(stampFile, "utf8").trim() : null;
  if (last === now) {
    console.log(
      "The web app is up to date (same code as its last build), so it isn't built again.",
    );
    process.exit(0);
  }
}

const build = spawnSync("npm run build -w @workhub/web", { stdio: "inherit", shell: true });
if (build.status !== 0) process.exit(build.status ?? 1);
writeFileSync(stampFile, `${now}\n`);
