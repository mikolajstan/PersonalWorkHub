import { chmodSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

// node-pty runs a program in a pseudo terminal, the way a terminal app does, so full-screen
// programs like claude work. It's a native module: npm installs a ready-made build on macOS and
// Windows, and compiles one on Linux. It's an optional dependency, so if that fails the app still
// installs and runs, just without the terminal.

export type NodePty = typeof import("node-pty");
export type Pty = import("node-pty").IPty;

let loaded: { pty: NodePty; error: null } | { pty: null; error: string } | undefined;

/** Loads node-pty once. Returns why it can't be used, when it can't. */
export function loadPty(): { pty: NodePty; error: null } | { pty: null; error: string } {
  if (loaded) return loaded;
  try {
    const require = createRequire(import.meta.url);
    const pty = require("node-pty") as NodePty;
    makeSpawnHelperExecutable(require);
    loaded = { pty, error: null };
  } catch (error) {
    const message = error instanceof Error ? error.message.split("\n")[0] : String(error);
    loaded = {
      pty: null,
      error: `node-pty couldn't be loaded (${message}). Run npm install again, and check its output for node-pty.`,
    };
  }
  return loaded;
}

/**
 * On macOS, node-pty starts programs through a small helper file that npm unpacks without
 * permission to run, which fails with "posix_spawnp failed". Giving it that permission fixes it.
 */
function makeSpawnHelperExecutable(require: NodeJS.Require): void {
  if (process.platform === "win32") return;
  const root = path.dirname(require.resolve("node-pty/package.json"));
  const helpers = [
    path.join(root, "prebuilds", `${process.platform}-${process.arch}`, "spawn-helper"),
    path.join(root, "build", "Release", "spawn-helper"),
  ];
  for (const file of helpers) {
    try {
      const { mode } = statSync(file);
      if ((mode & 0o111) === 0) chmodSync(file, mode | 0o755);
    } catch {
      // Not there on this platform, or not ours to change: node-pty reports the real problem.
    }
  }
}
