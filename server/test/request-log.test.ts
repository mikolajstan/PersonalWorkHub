import { AGENT_USER_AGENT, APP_CLIENT_HEADER } from "@workhub/shared";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import { loadConfig } from "../src/config";
import { openDatabase } from "../src/db";
import { logTimestamp, setChangeLogging, setLogLevel } from "../src/lib/log";

let close: (() => void) | undefined;
afterEach(() => {
  close?.();
  setLogLevel("info");
  setChangeLogging(false);
});

/** An app that logs its requests and changes (the other tests turn both off). */
function loggingApp(env: NodeJS.ProcessEnv = {}) {
  const config = loadConfig({ DATABASE_PATH: ":memory:", ...env });
  const { db, sqlite } = openDatabase(config.databasePath);
  close = () => sqlite.close();
  return createApp({ db, config, logRequests: true, logChanges: true });
}

let lines: string[];

// Catch the log's lines (warnings and errors go to console.error), so they can be checked
// instead of printed.
beforeEach(() => {
  lines = [];
  const catchLine = (line: string) => void lines.push(line);
  vi.spyOn(console, "log").mockImplementation(catchLine);
  vi.spyOn(console, "error").mockImplementation(catchLine);
  // Plain lines, even where the terminal shows colour.
  vi.stubEnv("NO_COLOR", "1");
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

/** The lines without their date and time, and without timings and sizes. */
const entries = () =>
  lines.map((line) => line.replace(/^\[.*?\] /, "").replace(/ \(\d+\.\d ms(, [\d.]+ k?B)?/, " ("));

describe("request log", () => {
  it("starts each line with the local date and time, the level and the kind", async () => {
    await request(loggingApp({ LOG_LEVEL: "debug" }))
      .get("/api/tasks")
      .set("User-Agent", "curl/8.7.1");
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(
      /^\[\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\] DEBUG Request  GET \/api\/tasks 200 \(\d+\.\d ms, \d+ B, by curl\/8\.7\.1\)$/,
    );
  });

  it("leaves out the requests that went fine, at info", async () => {
    const app = loggingApp();
    await request(app).get("/api/health");
    await request(app).get("/api/tags");
    const first = await request(app).get("/api/tags");
    await request(app).get("/api/tags").set("If-None-Match", first.headers.etag!).expect(304);
    expect(lines).toEqual([]);
  });

  it("shows each of them in debug, health checks and 304s too, with who sent it", async () => {
    const app = loggingApp({ LOG_LEVEL: "debug" });
    await request(app).get("/api/health").set(APP_CLIENT_HEADER, "web");
    const first = await request(app).get("/api/tags").set("User-Agent", "claude-cli/2.1");
    await request(app)
      .get("/api/tags")
      .set("If-None-Match", first.headers.etag!)
      .set("User-Agent", "Mozilla/5.0 (Macintosh)")
      .expect(304);

    expect(entries()).toEqual([
      "DEBUG Request  GET /api/health 200 (, by the app)",
      "DEBUG Request  GET /api/tags 200 (, by claude-cli/2.1)",
      "DEBUG Request  GET /api/tags 304 (, by a browser)",
    ]);
  });

  it("warns about each refused request, with the reason, at info", async () => {
    const app = loggingApp();
    await request(app)
      .post("/api/task-notes/999/entries")
      .set("User-Agent", "curl/8.7.1")
      .send({ body: "Found it" })
      .expect(404);
    await request(app).post("/api/tasks").set(APP_CLIENT_HEADER, "web").send({}).expect(400);
    await request(app).get("/api/nothing-here").expect(404);

    const [missing, invalid, noRoute] = entries();
    expect(missing).toMatch(
      /^WARN  Request  POST \/api\/task-notes\/999\/entries 404 \w+: .*999.* \(, by curl\/8\.7\.1\)$/,
    );
    expect(invalid).toMatch(
      /^WARN  Request  POST \/api\/tasks 400 \w+: .*title.* \(, by the app\)$/,
    );
    expect(noRoute).toBe(
      "WARN  Request  GET /api/nothing-here 404 not_found: No API route for GET /api/nothing-here (, by an unnamed program)",
    );
    expect(lines).toHaveLength(3);
  });

  it("adds what a change sent, in debug", async () => {
    const app = loggingApp({ LOG_LEVEL: "debug" });
    await request(app).post("/api/tags").send({ name: "urgent" }).expect(201);
    await request(app).post("/api/tags").send({ name: "urgent" }).expect(409);

    expect(entries()).toEqual([
      expect.stringMatching(/^INFO  Tag      #\d+ "urgent": Added \(by an unnamed program\)$/),
      "DEBUG Request  POST /api/tags 201 (, by an unnamed program)",
      'DEBUG Request    sent {"name":"urgent"}',
      expect.stringMatching(/^WARN  Request  POST \/api\/tags 409 /),
      'DEBUG Request    sent {"name":"urgent"}',
    ]);
  });

  it("can switch debug on and off while the server runs, from Settings", async () => {
    const app = loggingApp();
    await request(app).patch("/api/settings").send({ logLevel: "debug" }).expect(200);
    await request(app).get("/api/health");
    await request(app).patch("/api/settings").send({ logLevel: "info" }).expect(200);
    await request(app).get("/api/health");

    expect(entries()).toEqual([
      "INFO  Settings Log level: debug",
      "DEBUG Request  PATCH /api/settings 200 (, by an unnamed program)",
      'DEBUG Request    sent {"logLevel":"debug"}',
      "DEBUG Request  GET /api/health 200 (, by an unnamed program)",
      "INFO  Settings Log level: info",
    ]);
  });
});

describe("change log", () => {
  it("says what changed in a client, and when it's deleted and restored", async () => {
    const app = loggingApp();
    const { body: group } = await request(app).post("/api/groups").send({ name: "Studio" });
    const { body: client } = await request(app).post("/api/clients").send({ name: "Acme Inc" });
    await request(app)
      .patch(`/api/clients/${client.id}`)
      .send({ name: "Acme", groupId: group.id, domain: "acme.com", guidelines: "Be quick." })
      .expect(200);
    await request(app).patch(`/api/clients/${client.id}`).send({ name: "Acme" }).expect(200);
    await request(app).delete(`/api/clients/${client.id}`).expect(200);
    await request(app).post(`/api/clients/${client.id}/restore`).expect(200);
    await request(app).post(`/api/clients/${client.id}/restore`).expect(200);

    const c = `#${client.id}`;
    expect(entries()).toEqual([
      `INFO  Group    #${group.id} "Studio": Added (by an unnamed program)`,
      `INFO  Client   ${c} "Acme Inc": Added (by an unnamed program)`,
      `INFO  Client   ${c} "Acme": Name changed from "Acme Inc" to "Acme"; Group changed from none to #${group.id} "Studio"; Domain changed from none to "acme.com"; Guidelines added (by an unnamed program)`,
      `INFO  Client   ${c} "Acme": Deleted (by an unnamed program)`,
      `INFO  Client   ${c} "Acme": Restored (by an unnamed program)`,
    ]);
  });

  it("logs a delete or restore that changes nothing only once, even in the same millisecond", async () => {
    // Every request at the same moment: comparing times can't tell the changes apart (#74).
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-11T12:00:00.000Z") });
    try {
      const app = loggingApp();
      const { body: tag } = await request(app).post("/api/tags").send({ name: "SEO" });
      await request(app).delete(`/api/tags/${tag.id}`).expect(200);
      await request(app).delete(`/api/tags/${tag.id}`).expect(200);
      await request(app).post(`/api/tags/${tag.id}/restore`).expect(200);
      await request(app).post(`/api/tags/${tag.id}/restore`).expect(200);
      const { body: group } = await request(app).post("/api/groups").send({ name: "Studio" });
      await request(app).delete(`/api/groups/${group.id}`).expect(200);
      await request(app).post("/api/groups").send({ name: "Studio" }).expect(201);
      const { body: status } = await request(app)
        .post("/api/task-statuses")
        .send({ label: "In review", category: "in_progress" });
      await request(app).delete(`/api/task-statuses/${status.id}`).expect(200);
      await request(app).delete(`/api/task-statuses/${status.id}`).expect(200);
      await request(app).post(`/api/task-statuses/${status.id}/restore`).expect(200);
      await request(app).post(`/api/task-statuses/${status.id}/restore`).expect(200);

      const by = "(by an unnamed program)";
      expect(entries()).toEqual([
        `INFO  Tag      #${tag.id} "SEO": Added ${by}`,
        `INFO  Tag      #${tag.id} "SEO": Deleted ${by}`,
        `INFO  Tag      #${tag.id} "SEO": Restored ${by}`,
        `INFO  Group    #${group.id} "Studio": Added ${by}`,
        `INFO  Group    #${group.id} "Studio": Deleted ${by}`,
        `INFO  Group    #${group.id} "Studio": Restored ${by}`,
        `INFO  Status   #${status.id} "In review": Added (in_progress) ${by}`,
        `INFO  Status   #${status.id} "In review": Retired ${by}`,
        `INFO  Status   #${status.id} "In review": Restored ${by}`,
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("says what changed in a task status and in the settings", async () => {
    const app = loggingApp();
    const { body: status } = await request(app)
      .post("/api/task-statuses")
      .send({ label: "In review", category: "in_progress" })
      .expect(201);
    await request(app)
      .patch(`/api/task-statuses/${status.id}`)
      .send({ label: "Review", position: 9 })
      .expect(200);
    await request(app).patch(`/api/task-statuses/${status.id}`).send({ position: 3 }).expect(200);
    await request(app).delete(`/api/task-statuses/${status.id}`).expect(200);
    await request(app)
      .patch("/api/settings")
      .send({ stuckAfterDays: 10, terminalEnabled: false, agentGuidelines: "Ask first." })
      .expect(200);
    await request(app).patch("/api/settings").send({ agentGuidelines: null }).expect(200);

    const s = `#${status.id}`;
    expect(entries()).toEqual([
      `INFO  Status   ${s} "In review": Added (in_progress) (by an unnamed program)`,
      `INFO  Status   ${s} "Review": Label changed from "In review" to "Review" (by an unnamed program)`,
      `INFO  Status   ${s} "Review": Retired (by an unnamed program)`,
      "INFO  Settings Days before a task counts as stuck changed from 14 to 10; Terminal module changed from on to off; Agent guidelines changed; Built-in agent guidelines changed from in use to not in use (by an unnamed program)",
      "INFO  Settings Agent guidelines changed; Built-in agent guidelines changed from not in use to in use (by an unnamed program)",
    ]);
  });
});

describe("who made a change", () => {
  it("is in each change's line, at every level: the app, an agent and its task, a program", async () => {
    const app = loggingApp();
    const { body: task } = await request(app)
      .post("/api/tasks")
      .set(APP_CLIENT_HEADER, "web")
      .send({ title: "Fix the header" })
      .expect(201);
    await request(app)
      .patch(`/api/tasks/${task.id}`)
      .set("User-Agent", `${AGENT_USER_AGENT} (task #${task.id})`)
      .send({ status: "in_progress" })
      .expect(200);
    await request(app)
      .post("/api/tags")
      .set("User-Agent", "curl/8.7.1")
      .send({ name: "urgent" })
      .expect(201);

    expect(entries()).toEqual([
      `INFO  Task     #${task.id} "Fix the header": Created as To do (by the app)`,
      `INFO  Task     #${task.id} "Fix the header": Status changed from To do to In progress (by claude-agent (task #${task.id}))`,
      expect.stringMatching(/^INFO  Tag      #\d+ "urgent": Added \(by curl\/8\.7\.1\)$/),
    ]);
  });

  it("names an agent in full in the request log too", async () => {
    await request(loggingApp())
      .patch("/api/tasks/999")
      .set("User-Agent", "claude-agent  (task #999)")
      .send({ title: "Fixed" })
      .expect(404);
    expect(entries()).toEqual([
      expect.stringMatching(
        /^WARN  Request  PATCH \/api\/tasks\/999 404 .* \(, by claude-agent \(task #999\)\)$/,
      ),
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
  it("write log files to data/logs by default", () => {
    expect(loadConfig({}).logDir).toMatch(/data[\\/]logs$/);
  });

  it("can turn log files off", () => {
    expect(loadConfig({ LOG_DIR: "" }).logDir).toBeNull();
  });
});
