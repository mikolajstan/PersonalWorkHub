import { readFileSync, renameSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

// claude asks "Is this a directory you trust?" the first time it runs in a folder, and keeps the
// answer in its own state file. Starting a chat with "Trust this folder" ticked records that
// answer there, so the question isn't asked.

/** claude's state file: ~/.claude.json, or in CLAUDE_CONFIG_DIR when that is set. */
export function claudeStateFile(): string {
  const dir = process.env.CLAUDE_CONFIG_DIR?.trim();
  return dir ? path.join(dir, ".claude.json") : path.join(os.homedir(), ".claude.json");
}

/**
 * Marks the folders as trusted in claude's state file, touching nothing else in it. Returns an
 * error message when the file can't be read or written (it's left as it was), and null otherwise.
 */
export function trustFolders(folders: string[], file = claudeStateFile()): string | null {
  try {
    let state: Record<string, unknown>;
    try {
      state = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      state = {};
    }
    if (typeof state !== "object" || state === null || Array.isArray(state)) {
      return `${file} isn't what claude writes, so it was left alone.`;
    }
    const projects = (state.projects ??= {}) as Record<string, Record<string, unknown>>;
    let changed = false;
    for (const folder of folders) {
      const entry = (projects[folder] ??= {});
      if (entry.hasTrustDialogAccepted !== true) {
        entry.hasTrustDialogAccepted = true;
        changed = true;
      }
    }
    if (!changed) return null;
    // Written beside it and moved over it, so claude never reads half a file.
    const temporary = `${file}.workhub-${process.pid}`;
    writeFileSync(temporary, JSON.stringify(state, null, 2), { mode: 0o600 });
    renameSync(temporary, file);
    return null;
  } catch (error) {
    return `Couldn't mark the folder as trusted in ${file}: ${(error as Error).message}`;
  }
}
