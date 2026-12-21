import { execFileSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

/** The files git tracks, or null when this isn't a git checkout (a downloaded copy, say). */
function trackedFiles(): string[] | null {
  try {
    const output = execFileSync("git", ["ls-files", "-z"], {
      cwd: repositoryRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    return output.split("\0").filter(Boolean);
  } catch {
    return null;
  }
}

describe("file names", () => {
  // macOS and Windows treat `MorningSummary.tsx` and `morningSummary.ts` as one file, so an import
  // can land on the wrong one and the app breaks there while it works on Linux (as in 1.1.0).
  it("never differ only in upper and lower case, because macOS and Windows would treat them as one file", () => {
    const files = trackedFiles();
    if (!files) return;

    const byLowerCaseName = new Map<string, string[]>();
    for (const file of files) {
      const key = file.toLowerCase();
      byLowerCaseName.set(key, [...(byLowerCaseName.get(key) ?? []), file]);
    }
    const clashes = [...byLowerCaseName.values()].filter((names) => names.length > 1);

    expect(clashes).toEqual([]);
  });

  // The same clash, one step removed: `alerts/Summary.tsx` and `alerts/summary.ts` also collide
  // when an import leaves out the extension, so compare names without it too.
  it("never differ only in case once the extension is left out of a web import", () => {
    const files = trackedFiles();
    if (!files) return;

    const byImportName = new Map<string, string[]>();
    for (const file of files.filter((name) => /\.(ts|tsx)$/.test(name))) {
      const key = file.replace(/\.(ts|tsx)$/, "").toLowerCase();
      byImportName.set(key, [...(byImportName.get(key) ?? []), file]);
    }
    const clashes = [...byImportName.values()].filter((names) => names.length > 1);

    expect(clashes).toEqual([]);
  });
});
