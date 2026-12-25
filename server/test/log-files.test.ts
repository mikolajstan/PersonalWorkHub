import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  log,
  logDebug,
  logError,
  setLogLevel,
  setLogRetentionDays,
  startLogFiles,
  stopLogFiles,
} from "../src/lib/log";
import { addDays, localDate } from "../src/lib/time";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "workhub-logs-"));
  // Keep the terminal quiet: these tests only look at the files.
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(async () => {
  await stopLogFiles();
  setLogLevel("info");
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

const today = localDate();
const file = (date: string) => path.join(dir, `workhub-${date}.log`);

describe("log files", () => {
  it("get the day's entries, at the log's level, with their kind, without colours", async () => {
    startLogFiles(dir, 14);
    log("server", "Started");
    logDebug("request", "Not shown at info");
    setLogLevel("debug");
    logDebug("request", "Shown in debug");
    logError("server", "Broke", new Error("boom"));
    await stopLogFiles();

    const lines = readFileSync(file(today), "utf8").split("\n");
    expect(lines[0]).toMatch(/^\[\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\] INFO  Server   Started$/);
    expect(lines[1]).toMatch(/\] DEBUG Request  Shown in debug$/);
    expect(lines[2]).toMatch(/\] ERROR Server   Broke$/);
    expect(lines[3]).toContain("Error: boom");
    expect(lines.join("\n")).not.toContain("Not shown");
    expect(lines.join("\n")).not.toContain("\u001b[");
  });

  it("are kept for the number of days set, and other files are left alone", async () => {
    for (const date of [addDays(today, -1), addDays(today, -2), "2020-01-01"]) {
      writeFileSync(file(date), "old\n");
    }
    writeFileSync(path.join(dir, "notes.txt"), "mine");

    startLogFiles(dir, 2);
    log("server", "Started");
    await stopLogFiles();

    expect(existsSync(file(today))).toBe(true);
    expect(existsSync(file(addDays(today, -1)))).toBe(true);
    expect(existsSync(file(addDays(today, -2)))).toBe(false);
    expect(existsSync(file("2020-01-01"))).toBe(false);
    expect(existsSync(path.join(dir, "notes.txt"))).toBe(true);
  });

  it("are only deleted once the number of days is known, and right away when it drops", async () => {
    const lastWeek = addDays(today, -7);
    writeFileSync(file(lastWeek), "old\n");

    // The server starts the files before the database, which holds the number of days.
    startLogFiles(dir);
    log("server", "Started");
    expect(existsSync(file(lastWeek))).toBe(true);

    setLogRetentionDays(14);
    expect(existsSync(file(lastWeek))).toBe(true);
    setLogRetentionDays(3);
    expect(existsSync(file(lastWeek))).toBe(false);
    await stopLogFiles();
    expect(existsSync(file(today))).toBe(true);
  });

  it("add to the day's file when the server starts again", async () => {
    writeFileSync(file(today), "earlier\n");
    startLogFiles(dir, 14);
    log("server", "Started again");
    await stopLogFiles();
    expect(readFileSync(file(today), "utf8")).toMatch(
      /^earlier\n\[.*\] INFO  Server   Started again\n$/,
    );
  });

  it("of the dev database have their own name, and DEV on each line", async () => {
    writeFileSync(file(today), "live\n");
    startLogFiles(dir, 14, "dev");
    log("server", "Started");
    await stopLogFiles();

    expect(readFileSync(path.join(dir, `workhub-dev-${today}.log`), "utf8")).toMatch(
      /^\[\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\] DEV INFO  Server   Started\n$/,
    );
    expect(readFileSync(file(today), "utf8")).toBe("live\n");
  });

  it.each(["live", "dev"] as const)("of the %s database only clear out their own", async (own) => {
    const old = {
      live: file("2020-01-01"),
      dev: path.join(dir, "workhub-dev-2020-01-01.log"),
    };
    writeFileSync(old.live, "old\n");
    writeFileSync(old.dev, "old\n");

    startLogFiles(dir, 2, own);
    log("server", "Started");
    await stopLogFiles();

    expect(existsSync(old.live)).toBe(own !== "live");
    expect(existsSync(old.dev)).toBe(own !== "dev");
  });
});
