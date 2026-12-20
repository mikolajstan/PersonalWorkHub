import { realpathSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";

// The folders a terminal runs in and the extra folders claude may reach. You type them in the
// terminal window, so they're checked here before a shell starts in one.

/**
 * The folder you typed, as a real path: ~ is your home folder, and a relative path is taken from
 * `base` (the terminal's usual folder). Symbolic links are resolved, the way claude sees its
 * folder, so the chats it keeps for the folder are found again.
 */
export function resolveFolder(
  input: string | undefined,
  base: string,
): { folder: string; error: null } | { folder: null; error: string } {
  const typed = input?.trim() || base;
  const expanded = typed.replace(/^~(?=$|[\\/])/, os.homedir());
  const absolute = path.resolve(base, expanded);
  let real: string;
  try {
    real = realpathSync(absolute);
  } catch {
    return { folder: null, error: `The folder ${typed} doesn't exist.` };
  }
  if (!statSync(real).isDirectory()) {
    return { folder: null, error: `${typed} is a file, not a folder.` };
  }
  return { folder: real, error: null };
}

/** An argument for the command typed into the shell, quoted only when it needs to be. */
export function shellArg(value: string, windows = process.platform === "win32"): string {
  if (/^[\w@%+=:,./\\-]+$/.test(value)) return value;
  // PowerShell and POSIX shells both take a single-quoted string as it is; only the quote itself
  // needs care.
  return windows ? `'${value.replace(/'/g, "''")}'` : `'${value.replace(/'/g, `'\\''`)}'`;
}
