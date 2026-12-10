import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import { loadConfig } from "../src/config";
import { openDatabase } from "../src/db";
import { logTimestamp, setLogLevel } from "../src/lib/log";

let close: (() => void) | undefined;
afterEach(() => {
  close?.();
  setLogLevel("info");
});

/** An app that logs its requests (the other tests turn that off). */
function loggingApp(env: NodeJS.ProcessEnv = {}) {
  const config = loadConfig({ DATABASE_PATH: ":memory:", ...env });
  const { db, sqlite } = openDatabase(config.databasePath);
  close = () => sqlite.close();
  return createApp({ db, config, logRequests: true });
}

describe("request log", () => {
  let lines: string[];

  // Catch console.log, so the lines can be checked instead of printed.
  beforeEach(() => {
    lines = [];
    vi.spyOn(console, "log").mockImplementation((line: string) => lines.push(line));
    // Plain lines, even where the terminal shows colour.
    vi.stubEnv("NO_COLOR", "1");
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("starts each line with the local date and time, and the level", async () => {
    await request(loggingApp()).get("/api/tasks");
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(
      /^\[\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\] INFO  GET \/api\/tasks 200 \(\d+\.\d ms\)$/,
    );
  });

  it("leaves out health checks and 304s by default", async () => {
    const app = loggingApp();
    await request(app).get("/api/health");
    const first = await request(app).get("/api/tags");
    await request(app).get("/api/tags").set("If-None-Match", first.headers.etag!).expect(304);

    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("GET /api/tags 200");
  });

  it("shows them with LOG_LEVEL=debug", async () => {
    const app = loggingApp({ LOG_LEVEL: "debug" });
    await request(app).get("/api/health");
    const first = await request(app).get("/api/tags");
    await request(app).get("/api/tags").set("If-None-Match", first.headers.etag!).expect(304);

    expect(lines.map((line) => line.replace(/^\[.*?\] /, "").replace(/ \(.*$/, ""))).toEqual([
      "DEBUG GET /api/health 200",
      "INFO  GET /api/tags 200",
      "DEBUG GET /api/tags 304",
    ]);
  });

  it("adds the answer's size and what a change sent, in debug", async () => {
    const app = loggingApp({ LOG_LEVEL: "debug" });
    await request(app).post("/api/tags").send({ name: "urgent" }).expect(201);

    expect(lines[0]).toMatch(/INFO  POST \/api\/tags 201 \(\d+\.\d ms, \d+ B\)$/);
    expect(lines[1]).toMatch(/DEBUG   sent \{"name":"urgent"\}$/);
  });

  it("can switch debug on and off while the server runs, from Settings", async () => {
    const app = loggingApp();
    await request(app).patch("/api/settings").send({ logLevel: "debug" }).expect(200);
    await request(app).get("/api/health");
    await request(app).patch("/api/settings").send({ logLevel: "info" }).expect(200);
    await request(app).get("/api/health");

    const entries = lines.map((line) => line.replace(/^\[.*?\] /, "").replace(/ \(.*$/, ""));
    expect(entries).toEqual([
      "INFO  Log level: debug",
      "INFO  PATCH /api/settings 200",
      'DEBUG   sent {"logLevel":"debug"}',
      "DEBUG GET /api/health 200",
      "INFO  Log level: info",
      "INFO  PATCH /api/settings 200",
    ]);
  });
});

describe("LOG_LEVEL", () => {
  it("defaults to info and accepts debug in any case", () => {
    expect(loadConfig({}).logLevel).toBe("info");
    expect(loadConfig({ LOG_LEVEL: "DEBUG" }).logLevel).toBe("debug");
  });

  it("refuses anything else, so a typo doesn't go unnoticed", () => {
    expect(() => loadConfig({ LOG_LEVEL: "verbose" })).toThrow(/LOG_LEVEL must be one of/);
  });
});

describe("logTimestamp", () => {
  it("formats a moment in this computer's time zone", () => {
    expect(logTimestamp(new Date(2026, 11, 6, 9, 5, 3))).toBe("2026-12-06 09:05:03");
  });
});

describe("log settings", () => {
  it("keep 14 days of log files in data/logs by default", () => {
    const config = loadConfig({});
    expect(config.logDir).toMatch(/data[\\/]logs$/);
    expect(config.logRetentionDays).toBe(14);
  });

  it("can turn log files off, and refuse a number of days that isn't one", () => {
    expect(loadConfig({ LOG_DIR: "" }).logDir).toBeNull();
    expect(() => loadConfig({ LOG_RETENTION_DAYS: "0" })).toThrow(/LOG_RETENTION_DAYS/);
  });
});
