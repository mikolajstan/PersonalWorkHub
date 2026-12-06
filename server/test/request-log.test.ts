import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import { loadConfig } from "../src/config";
import { openDatabase } from "../src/db";
import { logTimestamp } from "../src/lib/log";

let close: (() => void) | undefined;
afterEach(() => close?.());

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
  });
  afterEach(() => vi.restoreAllMocks());

  it("starts each line with the local date and time", async () => {
    await request(loggingApp()).get("/api/tasks");
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^\[\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\] GET \/api\/tasks 200 \(/);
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
      "GET /api/health 200",
      "GET /api/tags 200",
      "GET /api/tags 304",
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
