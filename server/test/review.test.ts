import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { HttpError } from "../src/http/errors";
import { claudeRunner, type RunAgent } from "../src/lib/agent";
import { addDays, dateInZone } from "../src/lib/time";
import { createTestApp } from "./helpers";

// A stand-in for the agent: remembers what it was asked and answers with a fixed text.
let prompts: string[];
let answer: () => Promise<string>;
const fakeAgent: RunAgent = async (prompt) => {
  prompts.push(prompt);
  return answer();
};

let test: ReturnType<typeof createTestApp>;
beforeEach(() => {
  prompts = [];
  answer = async () => "## Bayonet (1 h)\n- Did things";
  test = createTestApp({}, { summaryAgent: fakeAgent });
});
afterEach(() => test.sqlite.close());

const api = () => request(test.app);

async function createTask(body: Record<string, unknown> = { title: "Audit the shop" }) {
  const res = await api().post("/api/tasks").send(body);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body;
}

/** Adds a finished time entry, e.g. addEntry(task, "2026-12-18T10:00:00Z", 30, "Checked images"). */
async function addEntry(task: { id: number }, startedAt: string, minutes: number, note = "") {
  const endedAt = new Date(Date.parse(startedAt) + minutes * 60_000).toISOString();
  const res = await api()
    .post(`/api/tasks/${task.id}/time-entries`)
    .send({ startedAt, endedAt, note });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body;
}

/** Writes a note, then pretends it was written at `at`. */
async function addNote(task: { id: number }, label: string, body: string, at: string) {
  const res = await api().post(`/api/tasks/${task.id}/notes`).send({ label, body });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  test.sqlite
    .prepare("UPDATE task_note_entries SET created_at = ? WHERE note_id = ?")
    .run(at, res.body.id);
  return res.body;
}

const review = async (query: Record<string, string> = {}) =>
  (
    await api()
      .get("/api/review")
      .query({ timeZone: "UTC", ...query })
      .expect(200)
  ).body;

describe("the review", () => {
  it("covers yesterday when no range is given, with every day listed", async () => {
    const yesterday = addDays(dateInZone(new Date(), "UTC"), -1);
    const body = await review();
    expect(body).toMatchObject({ from: yesterday, to: yesterday, timeZone: "UTC", tasks: [] });
    expect(body.days).toEqual([{ date: yesterday, trackedSeconds: 0, entries: 0 }]);
    expect(body.totals).toEqual({
      trackedSeconds: 0,
      entries: 0,
      tasksWorked: 0,
      notes: 0,
      finished: 0,
      cancelled: 0,
    });
  });

  it("lists the tasks with the latest entry first, each with its entries, latest first", async () => {
    const morning = await createTask({ title: "Morning task" });
    const afternoon = await createTask({ title: "Afternoon task" });
    await addEntry(morning, "2026-12-18T08:00:00.000Z", 60, "Early work");
    await addEntry(afternoon, "2026-12-18T16:00:00.000Z", 30, "Late work");
    await addEntry(morning, "2026-12-18T09:30:00.000Z", 15, "More early work");

    const body = await review({ from: "2026-12-18" });
    expect(body.tasks.map((task: { title: string }) => task.title)).toEqual([
      "Afternoon task",
      "Morning task",
    ]);
    const [late, early] = body.tasks;
    expect(late.trackedSeconds).toBe(30 * 60);
    expect(early.trackedSeconds).toBe(75 * 60);
    expect(early.entries.map((entry: { note: string }) => entry.note)).toEqual([
      "More early work",
      "Early work",
    ]);
    expect(body.totals).toMatchObject({ trackedSeconds: 105 * 60, entries: 3, tasksWorked: 2 });
    expect(body.days).toEqual([{ date: "2026-12-18", trackedSeconds: 105 * 60, entries: 3 }]);
  });

  it("keeps to the range, and lists the days with nothing as empty", async () => {
    const task = await createTask();
    await addEntry(task, "2026-12-17T10:00:00.000Z", 10, "Before");
    await addEntry(task, "2026-12-18T10:00:00.000Z", 20, "Friday");
    await addEntry(task, "2026-12-20T10:00:00.000Z", 40, "After");

    const body = await review({ from: "2026-12-18", to: "2026-12-19" });
    expect(body.tasks[0].entries.map((entry: { note: string }) => entry.note)).toEqual(["Friday"]);
    expect(body.days).toEqual([
      { date: "2026-12-18", trackedSeconds: 20 * 60, entries: 1 },
      { date: "2026-12-19", trackedSeconds: 0, entries: 0 },
    ]);
  });

  it("puts an entry on the day it started, in the time zone asked for", async () => {
    const task = await createTask();
    // 23:30 UTC on Friday is already Saturday 00:30 in Warsaw.
    await addEntry(task, "2026-12-18T23:30:00.000Z", 45, "Late at night");

    expect((await review({ from: "2026-12-18" })).tasks).toHaveLength(1);
    expect((await review({ from: "2026-12-19" })).tasks).toHaveLength(0);
    const warsaw = { timeZone: "Europe/Warsaw" };
    expect((await review({ from: "2026-12-18", ...warsaw })).tasks).toHaveLength(0);
    const saturday = await review({ from: "2026-12-19", ...warsaw });
    expect(saturday.tasks).toHaveLength(1);
    // It ran into Sunday in UTC, but belongs to the day it started on.
    expect(saturday.days).toEqual([{ date: "2026-12-19", trackedSeconds: 45 * 60, entries: 1 }]);
  });

  it("leaves out deleted entries and notes", async () => {
    const task = await createTask();
    const entry = await addEntry(task, "2026-12-18T10:00:00.000Z", 20, "Deleted soon");
    await addEntry(task, "2026-12-18T11:00:00.000Z", 10, "Stays");
    const note = await addNote(task, "Findings", "Gone", "2026-12-18T12:00:00.000Z");
    await api().delete(`/api/time-entries/${entry.id}`).expect(200);
    await api().delete(`/api/task-notes/${note.id}`).expect(200);

    const body = await review({ from: "2026-12-18" });
    expect(body.tasks[0].entries).toHaveLength(1);
    expect(body.totals).toMatchObject({ entries: 1, notes: 0 });
  });

  it("shows the notes written in the range, with the task they belong to", async () => {
    const task = await createTask({ title: "Has both" });
    await addEntry(task, "2026-12-18T10:00:00.000Z", 20, "Worked");
    await addNote(task, "Plan", "Before the range", "2026-12-17T12:00:00.000Z");
    await addNote(task, "Findings", "First finding", "2026-12-18T11:00:00.000Z");
    await addNote(task, "Findings", "Second finding", "2026-12-18T15:00:00.000Z");

    const body = await review({ from: "2026-12-18" });
    expect(body.tasks[0].notes.map((note: { body: string }) => note.body)).toEqual([
      "Second finding",
      "First finding",
    ]);
    expect(body.tasks[0].notes[0]).toMatchObject({ label: "Findings" });
    expect(body.totals.notes).toBe(2);
  });

  it("lists tasks with only notes, finished or cancelled ones apart, and counts them", async () => {
    const notesOnly = await createTask({ title: "Only notes" });
    const finished = await createTask({ title: "Finished without time" });
    const cancelled = await createTask({ title: "Cancelled one" });
    const untouched = await createTask({ title: "Not in the range" });
    await addNote(notesOnly, "Findings", "Looked into it", "2026-12-18T10:00:00.000Z");
    await api().patch(`/api/tasks/${finished.id}`).send({ status: "done" }).expect(200);
    await api().patch(`/api/tasks/${cancelled.id}`).send({ status: "cancelled" }).expect(200);
    test.sqlite
      .prepare("UPDATE tasks SET ended_at = ? WHERE id = ?")
      .run("2026-12-18T14:00:00.000Z", finished.id);
    test.sqlite
      .prepare("UPDATE tasks SET ended_at = ? WHERE id = ?")
      .run("2026-12-18T16:00:00.000Z", cancelled.id);
    void untouched;

    const body = await review({ from: "2026-12-18" });
    expect(body.tasks).toEqual([]);
    expect(body.otherTasks.map((task: { title: string }) => task.title)).toEqual([
      "Cancelled one",
      "Finished without time",
      "Only notes",
    ]);
    expect(body.otherTasks[0]).toMatchObject({
      statusCategory: "cancelled",
      endedAt: "2026-12-18T16:00:00.000Z",
    });
    expect(body.totals).toMatchObject({ finished: 1, cancelled: 1, tasksWorked: 0, notes: 1 });
  });

  it("names the client, project and status, and the parent of a subtask", async () => {
    const client = (await api().post("/api/clients").send({ name: "Bayonet" }).expect(201)).body;
    const project = (
      await api().post("/api/projects").send({ clientId: client.id, name: "Speed" }).expect(201)
    ).body;
    const parent = await createTask({ title: "Parent" });
    const sub = await createTask({
      title: "Child",
      parentId: parent.id,
      clientId: client.id,
      projectId: project.id,
      status: "in_progress",
    });
    await addEntry(sub, "2026-12-18T10:00:00.000Z", 5, "Done a bit");

    const [task] = (await review({ from: "2026-12-18" })).tasks;
    expect(task).toMatchObject({
      id: sub.id,
      parentId: parent.id,
      clientName: "Bayonet",
      projectName: "Speed",
      status: "in_progress",
      statusLabel: "In progress",
      statusCategory: "in_progress",
    });
  });

  it("shows the days a task was on My day, and lists tasks that were only planned", async () => {
    const worked = await createTask({ title: "Planned and worked" });
    const planned = await createTask({ title: "Planned only" });
    await addEntry(worked, "2026-12-18T10:00:00.000Z", 5, "Worked");
    for (const task of [worked, planned]) {
      await api().patch(`/api/tasks/${task.id}`).send({ myDay: true }).expect(200);
    }
    // Planned from Friday 18th, and taken off after Saturday 19th (removed on the 20th).
    test.sqlite
      .prepare("UPDATE my_day_entries SET added_on = '2026-12-18', removed_on = '2026-12-20'")
      .run();

    const body = await review({ from: "2026-12-17", to: "2026-12-21" });
    expect(body.tasks[0].plannedDays).toEqual(["2026-12-18", "2026-12-19"]);
    expect(body.otherTasks.map((task: { title: string }) => task.title)).toEqual(["Planned only"]);
    expect((await review({ from: "2026-12-20", to: "2026-12-21" })).otherTasks).toEqual([]);
  });

  it("counts a timer that still runs up to now", async () => {
    const task = await createTask();
    await api().post(`/api/tasks/${task.id}/timer`).send({}).expect(201);
    const body = await review({ from: dateInZone(new Date(), "UTC") });
    expect(body.tasks[0].entries[0]).toMatchObject({ endedAt: null });
    expect(body.tasks[0].entries[0].seconds).toBeLessThan(5);
    expect(body.totals.entries).toBe(1);
  });

  it("refuses a range that ends before it starts, is too long, or has an unknown time zone", async () => {
    const get = (query: Record<string, string>) => api().get("/api/review").query(query);
    const backwards = await get({ from: "2026-12-20", to: "2026-12-18" }).expect(400);
    expect(backwards.body.error.code).toBe("invalid_range");
    const tooLong = await get({ from: "2025-01-01", to: "2026-12-31" }).expect(400);
    expect(tooLong.body.error.code).toBe("range_too_long");
    await get({ from: "2026-12-18", to: "2027-12-18" }).expect(200);
    await get({ from: "2026-12-18", timeZone: "Mars/Olympus" }).expect(400);
    await get({ from: "18-12-2026" }).expect(400);
  });

  it("is described in the API documentation", async () => {
    const doc = (await api().get("/api/openapi.json").expect(200)).body;
    expect(Object.keys(doc.paths)).toEqual(expect.arrayContaining(["/review", "/review/summary"]));
  });
});

describe("the summary", () => {
  const summarize = (body: Record<string, string> = {}) =>
    api()
      .post("/api/review/summary")
      .send({ timeZone: "UTC", ...body });

  it("sends the range's entries and notes to the agent and returns what it wrote", async () => {
    const task = await createTask({ title: "Speed up the shop" });
    await addEntry(task, "2026-12-18T10:00:00.000Z", 90, "Converted the images to WebP");
    await addNote(task, "Findings", "All 694 images load fine", "2026-12-18T11:00:00.000Z");
    const outside = await createTask({ title: "Not in the range" });
    await addEntry(outside, "2026-12-10T10:00:00.000Z", 10, "Another week");

    const res = await summarize({ from: "2026-12-18" }).expect(200);
    expect(res.body).toMatchObject({
      from: "2026-12-18",
      to: "2026-12-18",
      model: "haiku",
      summary: "## Bayonet (1 h)\n- Did things",
      entries: 1,
      notes: 1,
    });
    expect(prompts).toHaveLength(1);
    expect(prompts[0]).toContain(`#${task.id} Speed up the shop`);
    // The summary has to name tasks by title, not only by number (the reader can't place #146).
    expect(prompts[0]).toContain("Never write a task number on its own");
    expect(prompts[0]).toContain("Fri 18 Dec 10:00–11:30 (1h 30m): Converted the images to WebP");
    expect(prompts[0]).toContain('"Findings": All 694 images load fine');
    expect(prompts[0]).not.toContain("Not in the range");
  });

  it("asks what Settings says, and the built-in request again after going back", async () => {
    const task = await createTask({ title: "Speed up the shop" });
    await addEntry(task, "2026-12-18T10:00:00.000Z", 90, "Converted the images to WebP");

    const mine = "Pisz po polsku. Jedno zdanie na zadanie.";
    await api()
      .patch("/api/settings")
      .send({ reviewSummaryPrompt: `  ${mine}\n` })
      .expect(200);
    await summarize({ from: "2026-12-18" }).expect(200);
    // Their text goes first, then the data; the built-in request is gone.
    expect(prompts[0]!.startsWith(`${mine}\n\nThe range: on 2026-12-18.`)).toBe(true);
    expect(prompts[0]).toContain(`#${task.id} Speed up the shop`);
    expect(prompts[0]).not.toContain("Never write a task number on its own");

    await api().patch("/api/settings").send({ reviewSummaryPrompt: null }).expect(200);
    await summarize({ from: "2026-12-18" }).expect(200);
    expect(prompts[1]).toContain("Never write a task number on its own");
    expect(prompts[1]).not.toContain(mine);
  });

  it("cuts long notes so the request stays a sensible size", async () => {
    const task = await createTask({ title: "Big notes" });
    await addEntry(task, "2026-12-18T10:00:00.000Z", 10, "Worked");
    for (let i = 0; i < 80; i++) {
      await addNote(task, `Note ${i}`, "word ".repeat(4000), "2026-12-18T11:00:00.000Z");
    }
    await summarize({ from: "2026-12-18" }).expect(200);
    expect(prompts[0]!.length).toBeLessThanOrEqual(150_000);
    expect(prompts[0]).toContain("Note 79");
  });

  it("says so when there is nothing in the range", async () => {
    const res = await summarize({ from: "2026-12-18" }).expect(400);
    expect(res.body.error.code).toBe("nothing_to_summarize");
    expect(prompts).toEqual([]);
  });

  it("passes on the agent's failures", async () => {
    const task = await createTask();
    await addEntry(task, "2026-12-18T10:00:00.000Z", 10, "Worked");

    answer = async () => "   ";
    expect((await summarize({ from: "2026-12-18" }).expect(502)).body.error.code).toBe(
      "summary_empty",
    );
    answer = async () => {
      throw new HttpError(503, "agent_not_found", "The command was not found.");
    };
    const missing = await summarize({ from: "2026-12-18" }).expect(503);
    expect(missing.body.error).toMatchObject({ code: "agent_not_found" });
  });
});

// The real runner, with a small shell script standing in for claude (not on Windows).
describe.skipIf(process.platform === "win32")("running the claude command", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(path.join(os.tmpdir(), "workhub-agent-"));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  /** A script that ignores its arguments, runs `body` with the prompt on stdin. */
  const script = (body: string) => {
    const file = path.join(dir, "claude");
    writeFileSync(file, `#!/bin/sh\n${body}\n`);
    chmodSync(file, 0o755);
    return file;
  };

  it("sends the prompt on stdin, asks for the model with no tools, and returns the answer", async () => {
    const file = script('echo "args: $@"; cat');
    const run = claudeRunner({ command: file, model: "haiku" });
    const out = await run("Hello there");
    expect(out).toContain("args: -p --model haiku --tools  --no-session-persistence");
    expect(out).toContain("Hello there");
  });

  it("says why it failed when the command stops with an error", async () => {
    const run = claudeRunner({
      command: script("echo 'Not logged in' >&2; exit 1"),
      model: "haiku",
    });
    await expect(run("x")).rejects.toMatchObject({ status: 502, code: "agent_failed" });
    await expect(run("x")).rejects.toThrow("Not logged in");
  });

  it("says so when the command does not exist", async () => {
    const run = claudeRunner({ command: path.join(dir, "missing"), model: "haiku" });
    await expect(run("x")).rejects.toMatchObject({ status: 503, code: "agent_not_found" });
  });

  it("stops a command that takes too long", async () => {
    const run = claudeRunner({ command: script("sleep 5"), model: "haiku" }, 150);
    await expect(run("x")).rejects.toMatchObject({ status: 504, code: "summary_timeout" });
  });

  it("runs one request at a time", async () => {
    const run = claudeRunner({ command: script("sleep 0.3; echo done"), model: "haiku" });
    const first = run("x");
    await expect(run("y")).rejects.toMatchObject({ status: 409, code: "summary_running" });
    expect(await first).toContain("done");
    expect(await run("z")).toContain("done");
  });
});
