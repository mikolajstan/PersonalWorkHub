import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { trustFolders } from "../src/terminal/trust";

describe("trustFolders", () => {
  const dirs: string[] = [];
  afterEach(() => dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })));
  const file = (content?: string) => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "trust-"));
    dirs.push(dir);
    const target = path.join(dir, ".claude.json");
    if (content !== undefined) writeFileSync(target, content);
    return target;
  };

  it("marks folders as trusted and keeps everything else", () => {
    const target = file(
      JSON.stringify({ theme: "dark", projects: { "/a": { allowedTools: ["x"] } } }),
    );
    expect(trustFolders(["/a", "/b"], target)).toBeNull();
    expect(JSON.parse(readFileSync(target, "utf8"))).toEqual({
      theme: "dark",
      projects: {
        "/a": { allowedTools: ["x"], hasTrustDialogAccepted: true },
        "/b": { hasTrustDialogAccepted: true },
      },
    });
  });

  it("makes the file when there is none, and leaves one it can't read alone", () => {
    const made = file();
    expect(trustFolders(["/a"], made)).toBeNull();
    expect(JSON.parse(readFileSync(made, "utf8")).projects["/a"].hasTrustDialogAccepted).toBe(true);
    const broken = file("{ not json");
    expect(trustFolders(["/a"], broken)).toContain("Couldn't mark");
    expect(readFileSync(broken, "utf8")).toBe("{ not json");
  });
});
