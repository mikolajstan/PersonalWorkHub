import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, createTerminalManager } from "../src/app";
import { loadConfig } from "../src/config";
import { openDatabase } from "../src/db";
import { setChangeLogging, setLogLevel } from "../src/lib/log";

const cleanups: (() => unknown)[] = [];
afterEach(async () => {
  // Clients first, then the server they talk to (they were added in the opposite order).
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

let test: Awaited<ReturnType<typeof startApp>>;
beforeEach(async () => {
  test = await startApp();
});

/** The app listening on a free port, with an empty database. */
async function startApp(env: NodeJS.ProcessEnv = {}, logRequests = false, logChanges = false) {
  const config = loadConfig({ DATABASE_PATH: ":memory:", DEV_DATABASE_PATH: ":memory:", ...env });
  const { db, sqlite } = openDatabase(config.databasePath);
  const terminal = createTerminalManager(config);
  const changed = vi.spyOn(terminal, "dataChanged");
  const app = createApp({ db, config, terminal, logRequests, logChanges });
  const server: Server = await new Promise((resolve) => {
    const started = app.listen(0, "127.0.0.1", () => resolve(started));
  });
  const url = new URL(`http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`);
  cleanups.push(async () => {
    terminal.close();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    sqlite.close();
  });
  return { app, url, changed, config };
}

async function connect(name = "claude-code", headers: Record<string, string> = {}) {
  const client = new Client({ name, version: "1.0.0" }, { versionNegotiation: { mode: "auto" } });
  await client.connect(new StreamableHTTPClientTransport(test.url, { requestInit: { headers } }));
  cleanups.push(() => client.close());
  return client;
}

/** Calls a tool; `data` is its answer read as JSON. */
async function call(client: Client, name: string, args: Record<string, unknown> = {}) {
  const result = await client.callTool({ name, arguments: args });
  const content = result.content as { type: string; text: string }[];
  const text = content[0]!.text;
  const failed = result.isError === true;
  const isJson = !failed && /^[{[]/.test(text);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { failed, text, data: (isJson ? JSON.parse(text) : null) as any };
}

const api = () => request(test.app);
const post = async (path: string, body: Record<string, unknown>) =>
  (await api().post(`/api${path}`).send(body).expect(201)).body;
const createTask = (body: Record<string, unknown> = {}) =>
  post("/tasks", { title: "Audit the shop", agentAllowed: true, ...body });
const getTask = async (id: number) => (await api().get(`/api/tasks/${id}`).expect(200)).body;

const TOOLS = [
  "get_guidelines",
  "list_tasks",
  "get_task",
  "get_note",
  "list_clients",
  "get_client",
  "get_my_day",
  "create_task",
  "update_task",
  "order_tasks",
  "add_note",
  "update_checklist",
  "start_timer",
  "stop_timer",
  "create_project",
  "update_project",
];
const READS = TOOLS.slice(0, 7);

/** A request as clients of the older protocol send it: no envelope, nothing remembered. */
const legacy = (method: string, params: unknown, headers: Record<string, string> = {}) =>
  api()
    .post("/mcp")
    .set({ Accept: "application/json, text/event-stream", Host: "localhost", ...headers })
    .send({ jsonrpc: "2.0", id: 1, method, params });

/** The answer of a legacy request, which comes as one server-sent event or as JSON. */
function legacyResult(res: request.Response) {
  const line = res.text.split("\n").find((each) => each.startsWith("data:"));
  return JSON.parse(line ? line.slice(5) : res.text).result;
}

describe("MCP server", () => {
  it("lists its tools, with plain schemas and annotations", async () => {
    const client = await connect();
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual([...TOOLS].sort());
    for (const tool of tools) {
      const schema = JSON.stringify(tool.inputSchema);
      expect(schema, tool.name).not.toContain("$ref");
      expect(schema, tool.name).not.toContain("$defs");
      expect(tool.inputSchema.additionalProperties, tool.name).toBe(false);
      expect(tool.annotations?.readOnlyHint, tool.name).toBe(READS.includes(tool.name));
      expect(tool.annotations?.openWorldHint).toBe(false);
      if (!READS.includes(tool.name)) expect(tool.annotations?.destructiveHint).toBe(false);
    }
    const long = tools.find((tool) => tool.name === "get_task")!;
    expect(long._meta).toMatchObject({ "anthropic/maxResultSizeChars": 200_000 });
    expect(client.getServerVersion()).toMatchObject({ name: "work-hub" });
    expect(client.getInstructions()).toContain("get_guidelines");
    expect(client.getInstructions()!.length).toBeLessThan(1500);
    expect(client.getInstructions()).not.toContain("dev copy");
  });

  it("says when it works on the dev copy", async () => {
    test = await startApp({ npm_lifecycle_event: "dev" });
    expect(test.config.database).toBe("dev");
    expect((await connect()).getInstructions()).toContain("dev copy");
  });

  it("serves clients of the older protocol", async () => {
    const hello = await legacy("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "old", version: "1" },
    }).expect(200);
    expect(legacyResult(hello).serverInfo.name).toBe("work-hub");

    const task = await createTask();
    const res = await legacy(
      "tools/call",
      { name: "start_timer", arguments: { taskId: task.id } },
      { "User-Agent": "cursor/1.2 (mac)" },
    ).expect(200);
    expect(legacyResult(res).isError).toBeUndefined();
    expect((await getTask(task.id)).timeEntries[0].agent).toBe(
      `mcp-agent cursor (task #${task.id})`,
    );
  });

  it("reads guidelines, tasks, clients and My day", async () => {
    const client = await connect();
    const acme = await post("/clients", {
      name: "Acme",
      groupId: 1,
      domain: "acme.example",
      guidelines: "Be careful.",
      passportFields: [
        { label: "Hosting", value: "OVH" },
        { label: "Hosting", value: "Backup host" },
      ],
    });
    const shop = await post("/projects", { clientId: acme.id, name: "Shop" });
    const task = await createTask({ projectId: shop.id, myDay: true, tags: ["seo"] });
    await createTask({ title: "Part", parentId: task.id });
    await createTask({ title: "Other", status: "done" });
    // Those changes came through the API, which reloads the pages too. Reading tools don't.
    test.changed.mockClear();

    expect((await call(client, "get_guidelines")).text).toContain("## What comes first");

    const list = (await call(client, "list_tasks", { limit: 1 })).data;
    expect(list).toMatchObject({ total: 1, tasks: [{ id: task.id, subtasks: "0/1" }] });
    expect(list.tasks[0]).toMatchObject({
      client: { id: acme.id, name: "Acme" },
      project: { id: shop.id, name: "Shop" },
      tags: ["seo"],
      agentAllowed: true,
      onMyDay: true,
    });
    expect(list.tasks[0]).not.toHaveProperty("dueDate");
    const all = (await call(client, "list_tasks", { view: "all", limit: 1 })).data;
    expect(all.more).toContain("offset 1");
    const done = (await call(client, "list_tasks", { status: "Done" })).data;
    expect(done.tasks.map((each: { title: string }) => each.title)).toEqual(["Other"]);
    const none = (await call(client, "list_tasks", { search: "nothing like it" })).data;
    expect(none).toEqual({ total: 0, tasks: [] });

    const clients = (await call(client, "list_clients", { search: "SHOP" })).data.clients;
    expect(clients).toEqual([
      expect.objectContaining({
        id: acme.id,
        domain: "acme.example",
        openTasks: 1,
        projects: [{ id: shop.id, name: "Shop", openTasks: 1 }],
      }),
    ]);
    const passport = (await call(client, "get_client", { id: acme.id })).data;
    expect(passport.guidelines).toBe("Be careful.");
    expect(passport.passport).toHaveLength(2);
    expect(passport.projects).toEqual([expect.objectContaining({ name: "Shop" })]);

    const day = (await call(client, "get_my_day")).data;
    expect(day.tasks.map((each: { id: number }) => each.id)).toEqual([task.id]);

    const detail = (await call(client, "get_task", { id: task.id, history: true })).data;
    expect(detail.client.passport[0]).toEqual({ label: "Hosting", value: "OVH" });
    expect(detail.project.name).toBe("Shop");
    expect(detail.subtasks[0].title).toBe("Part");
    expect(detail.history[0]).toContain("Created as To do");
    expect(detail).not.toHaveProperty("reminder");
    expect((await call(client, "get_task", { id: task.id })).data).not.toHaveProperty("history");

    const missing = await call(client, "get_task", { id: 999 });
    expect(missing).toMatchObject({ failed: true });
    expect(missing.text).toMatch(/^task_not_found: |^not_found: /);
    expect((await call(client, "list_tasks", { serach: "x" })).failed).toBe(true);
    expect(test.changed).toHaveBeenCalledTimes(0);
  });

  it("creates and updates tasks, and takes a status by its label", async () => {
    const client = await connect();
    const made = (
      await call(client, "create_task", {
        title: "Fix the header",
        status: "in PROGRESS",
        notes: [{ label: "Description", body: "Do it" }],
        checklist: ["Look"],
        dueDate: "2026-12-24",
      })
    ).data;
    expect(made).toMatchObject({ status: "in_progress", checklist: "0/1" });
    expect(test.changed).toHaveBeenCalledTimes(1);

    const updated = (
      await call(client, "update_task", { id: made.id, priority: "high", dueDate: null })
    ).data;
    expect(updated.priority).toBe("high");
    expect(updated).not.toHaveProperty("dueDate");
    expect(updated.reminder).toContain("not marked");
    expect((await getTask(made.id)).events.at(-1).sender).toBe(`claude-agent (task #${made.id})`);

    const unknown = await call(client, "update_task", { id: made.id, status: "nope" });
    expect(unknown.failed).toBe(true);
    expect(unknown.text).toContain('unknown_status: There\'s no status "nope"');
    expect(unknown.text).toContain('todo ("To do")');
    const nothing = await call(client, "update_task", { id: made.id });
    expect(nothing.text).toContain("nothing_to_change");

    const bell = (await api().get("/api/notifications").expect(200)).body.items;
    expect(bell).toContainEqual(
      expect.objectContaining({
        kind: "error",
        taskId: made.id,
        message: expect.stringContaining("(MCP update_task)"),
      }),
    );
    expect(test.changed).toHaveBeenCalledTimes(2);
  });

  it("creates a project, and changes only what it's sent", async () => {
    const client = await connect();
    const acme = await post("/clients", { name: "Acme" });
    const made = await call(client, "create_project", {
      clientId: acme.id,
      name: "Shop",
      workFolder: "~/work/shop",
      guidelines: "## Goal\n\nSell more.",
      passport: [
        { label: "Repository", value: "github.com/acme/shop" },
        { label: "Hosting", value: "OVH" },
      ],
    });
    expect(made.data).toEqual({ id: expect.any(Number), name: "Shop", clientId: acme.id });
    expect(test.changed).toHaveBeenCalled();
    const id = made.data.id as number;
    const project = async () => (await api().get(`/api/projects/${id}`).expect(200)).body;
    expect(await project()).toMatchObject({
      clientId: acme.id,
      workFolder: "~/work/shop",
      guidelines: "## Goal\n\nSell more.",
      passportFields: [
        { label: "Repository", value: "github.com/acme/shop" },
        { label: "Hosting", value: "OVH" },
      ],
    });

    // A label that's there changes its line in place, whatever the case; a new one goes last.
    const changed = await call(client, "update_project", {
      id,
      domain: "shop.example",
      passport: [
        { label: "repository", value: "gitlab.com/acme/shop" },
        { label: "Contact", value: "Jo" },
      ],
    });
    const passport = [
      { label: "Repository", value: "gitlab.com/acme/shop" },
      { label: "Hosting", value: "OVH" },
      { label: "Contact", value: "Jo" },
    ];
    // The guidelines can be long, so the answer leaves them out.
    expect(changed.data).toEqual({
      id,
      name: "Shop",
      domain: "shop.example",
      workFolder: "~/work/shop",
      passport,
    });
    expect(await project()).toMatchObject({
      guidelines: "## Goal\n\nSell more.",
      passportFields: passport,
    });

    await call(client, "update_project", { id, name: "Web shop", domain: null });
    expect(await project()).toMatchObject({
      name: "Web shop",
      domain: null,
      passportFields: passport,
    });
  });

  it("refuses project changes it can't make sense of, and changes nothing", async () => {
    const client = await connect();
    const acme = await post("/clients", { name: "Acme" });
    const twice = [
      { label: "Hosting", value: "OVH" },
      { label: "Hosting", value: "Backup host" },
    ];
    const shop = await post("/projects", {
      clientId: acme.id,
      name: "Shop",
      passportFields: twice,
    });
    const refused = async (name: string, args: Record<string, unknown>) => {
      const answer = await call(client, name, args);
      expect(answer.failed).toBe(true);
      return answer.text;
    };
    const update = (args: Record<string, unknown>) =>
      refused("update_project", { id: shop.id, ...args });

    expect(await refused("create_project", { clientId: 999, name: "X" })).toContain(
      "client_not_found",
    );
    expect(await update({})).toContain("nothing_to_change");
    expect(await update({ passport: [] })).toContain("nothing_to_change");
    // Two lines have this label, so it isn't clear which one is meant.
    expect(await update({ passport: [{ label: "hosting", value: "New" }] })).toContain(
      "label_repeated: The passport has 2 lines",
    );
    expect(
      await update({
        name: "Renamed",
        passport: [
          { label: "Contact", value: "Jo" },
          { label: "contact", value: "Al" },
        ],
      }),
    ).toContain("label_repeated");
    const lines = Array.from({ length: 99 }, (_, i) => ({ label: `Line ${i}`, value: "x" }));
    expect(await update({ passport: lines })).toContain("too_many_lines");
    const after = (await api().get(`/api/projects/${shop.id}`).expect(200)).body;
    expect(after.name).toBe("Shop");
    expect(after.passportFields).toMatchObject(twice);

    await api().delete(`/api/projects/${shop.id}`).expect(200);
    expect(await update({ name: "Renamed" })).toContain("project_deleted");
    expect(await refused("update_project", { id: 999, name: "X" })).toContain("project_not_found");
  });

  it("puts tasks in order, and says when lists show another one", async () => {
    const client = await connect();
    const task = async (title: string, more = {}) =>
      (await createTask({ title, ...more })).id as number;
    const [design, build, launch] = [await task("Design"), await task("Build"), await task("Go")];
    const order = async (args: Record<string, unknown>) =>
      (await call(client, "order_tasks", args)).data;
    const listed = async () =>
      (await call(client, "list_tasks")).data.tasks.map((each: { id: number }) => each.id);

    expect(await order({ ids: [design, build, launch] })).toEqual({
      order: [design, build, launch],
    });
    expect(await listed()).toEqual([design, build, launch]);

    // A step in the middle of the plan, added later.
    const test = await task("Test");
    expect(await order({ ids: [test], after: build })).toEqual({ order: [build, test] });
    expect(await listed()).toEqual([design, build, test, launch]);

    // Lists show a more urgent task first, whatever the order.
    await call(client, "update_task", { id: launch, priority: "high" });
    const urgent = await order({ ids: [design, launch] });
    expect(urgent.order).toEqual([launch, design]);
    expect(urgent.note).toContain("priorities or due dates differ");

    // Subtasks stay in the order given, whatever their priority.
    const first = await task("First", { parentId: design, priority: "low" });
    const second = await task("Second", { parentId: design, priority: "high" });
    expect(await order({ ids: [first, second] })).toEqual({ order: [first, second] });

    const mixed = await call(client, "order_tasks", { ids: [first, build] });
    expect(mixed.failed).toBe(true);
    expect(mixed.text).toContain("different_parents");
  });

  it("logs the projects it adds and changes, like the API", async () => {
    test = await startApp({}, false, true);
    const lines: string[] = [];
    vi.spyOn(console, "log").mockImplementation((line) => void lines.push(String(line)));
    cleanups.push(() => {
      vi.restoreAllMocks();
      setChangeLogging(false);
    });
    const client = await connect();
    const acme = await post("/clients", { name: "Acme" });
    const { id } = (await call(client, "create_project", { clientId: acme.id, name: "Shop" })).data;
    await call(client, "update_project", { id, name: "Web shop", guidelines: "Be quick." });
    const log = lines.join("\n");
    expect(log).toContain(`#${id} "Shop": Added (by claude-agent)`);
    expect(log).toContain(
      `#${id} "Web shop": Name changed from "Shop" to "Web shop"; Guidelines added (by claude-agent)`,
    );
  });

  it("adds to a note that has the label already", async () => {
    const client = await connect();
    const task = await createTask({ agentAllowed: false });
    const first = (await call(client, "add_note", { taskId: task.id, label: "Plan", body: "A" }))
      .data;
    expect(first).toMatchObject({ created: true });
    expect(first.reminder).toContain("not marked");
    const second = (await call(client, "add_note", { taskId: task.id, label: "plan", body: "B" }))
      .data;
    expect(second).toMatchObject({ created: false, noteId: first.noteId });
    expect((await getTask(task.id)).notes).toHaveLength(1);
    const read = (await call(client, "get_task", { id: task.id })).data;
    expect(read.reminder).toContain("not marked");
    expect(read.notes[0].entries.map((entry: { body: string }) => entry.body)).toEqual(["B", "A"]);
  });

  it("leaves old note entries out of a long task, and get_note has them", async () => {
    const client = await connect();
    const task = await createTask();
    const big = (letter: string) => letter.repeat(15_000);
    const note = await post(`/tasks/${task.id}/notes`, { label: "Findings", body: big("a") });
    for (const letter of ["b", "c", "d"]) {
      await post(`/task-notes/${note.id}/entries`, { body: big(letter) });
    }
    const [read] = (await call(client, "get_task", { id: task.id })).data.notes;
    expect(read.leftOut).toContain(`get_note ${note.id}`);
    expect(read.entries.map((e: { omittedCharacters?: number }) => e.omittedCharacters)).toEqual([
      undefined,
      undefined,
      15_000,
      15_000,
    ]);
    const full = (await call(client, "get_note", { id: note.id })).data;
    expect(full.entries.map((e: { body: string }) => e.body[0])).toEqual(["d", "c", "b", "a"]);
  });

  it("always gives the whole prompt note, whose first entry is the prompt", async () => {
    const client = await connect();
    const task = await createTask();
    const prompt = await post(`/tasks/${task.id}/notes`, {
      label: "Starting prompt",
      body: "p".repeat(15_000),
    });
    await post(`/task-notes/${prompt.id}/entries`, { body: "A correction" });
    for (const label of ["A", "B"]) {
      const note = await post(`/tasks/${task.id}/notes`, { label, body: "x".repeat(15_000) });
      await post(`/task-notes/${note.id}/entries`, { body: "y".repeat(15_000) });
    }
    const { notes } = (await call(client, "get_task", { id: task.id })).data;
    const read = notes.find((note: { label: string }) => note.label === "Starting prompt");
    expect(read).not.toHaveProperty("leftOut");
    expect(read.entries.map((e: { body: string }) => e.body.length)).toEqual([12, 15_000]);
    expect(notes.some((note: { leftOut?: string }) => note.leftOut)).toBe(true);
  });

  it("leaves newest entries out too when there are many huge notes", async () => {
    const client = await connect();
    const task = await createTask();
    for (const label of ["A", "B", "C", "D"]) {
      await post(`/tasks/${task.id}/notes`, { label, body: label.repeat(50_000) });
    }
    const answer = await call(client, "get_task", { id: task.id });
    expect(answer.text.length).toBeLessThan(120_000);
    const notes = answer.data.notes as {
      label: string;
      leftOut?: string;
      entries: { body?: string; omittedCharacters?: number }[];
    }[];
    // The two written last are given in full.
    const given = notes.filter((note) => note.entries[0]!.body).map((note) => note.label);
    expect(given.sort()).toEqual(["C", "D"]);
    for (const note of notes.filter((each) => !given.includes(each.label))) {
      expect(note.entries[0]!.omittedCharacters).toBe(50_000);
      expect(note.leftOut).toContain("Some entries are left out here: get_note");
    }
  });

  it("shows a deleted group's clients as ungrouped", async () => {
    const client = await connect();
    const group = await post("/groups", { name: "Gone" });
    const acme = await post("/clients", { name: "Acme", groupId: group.id });
    const task = await createTask({ clientId: acme.id });
    expect((await call(client, "get_client", { id: acme.id })).data.group).toBe("Gone");
    await api().delete(`/api/groups/${group.id}`).expect(200);
    expect((await call(client, "get_client", { id: acme.id })).data).not.toHaveProperty("group");
    const detail = (await call(client, "get_task", { id: task.id })).data;
    expect(detail.client).not.toHaveProperty("group");
  });

  it("changes a checklist all or nothing", async () => {
    const client = await connect();
    const task = await createTask();
    const other = await createTask({ checklist: ["Theirs"] });
    const theirs = (await getTask(other.id)).checklist[0].id;

    const added = (await call(client, "update_checklist", { taskId: task.id, add: ["A", "B"] }))
      .data.checklist;
    const [a, b] = added.map((item: { id: number }) => item.id);

    const refused = await call(client, "update_checklist", {
      taskId: task.id,
      add: ["C"],
      check: [a, theirs],
    });
    expect(refused.text).toContain("checklist_item_not_found");
    expect((await getTask(task.id)).checklist).toMatchObject([
      { text: "A", done: false },
      { text: "B", done: false },
    ]);

    const changed = (
      await call(client, "update_checklist", {
        taskId: task.id,
        check: [a],
        edit: [{ id: b, text: "B2" }],
      })
    ).data;
    expect(changed.checklist).toEqual([
      { id: a, text: "A", done: true },
      { id: b, text: "B2" },
    ]);
    const unticked = await call(client, "update_checklist", { taskId: task.id, uncheck: [a] });
    expect(unticked.data.checklist[0]).toEqual({ id: a, text: "A" });
  });

  it("starts and stops the timer, takes over the user's and leaves another agent's", async () => {
    const claude = await connect();
    const cursor = await connect("Cursor");
    const task = await createTask();
    const taskId = task.id;

    const started = (await call(claude, "start_timer", { taskId, note: "Looking" })).data;
    expect(started.startedAt).toBeDefined();
    const theirs = await call(cursor, "start_timer", { taskId });
    expect(theirs.failed).toBe(true);
    expect(theirs.text).toContain(`claude-agent (task #${taskId}) started`);
    expect(theirs.text).toContain("Leave it alone");
    const own = await call(claude, "start_timer", { taskId });
    expect(own.text).toContain("timer_running: This task's timer already runs: you started it at");
    const foreign = await call(cursor, "stop_timer", { taskId, note: "Not mine" });
    expect(foreign.failed).toBe(true);
    expect(foreign.text).toContain("timer_of_another_agent");
    expect((await getTask(taskId)).timeEntries[0].endedAt).toBeNull();
    const running = (await call(claude, "get_task", { id: taskId })).data.runningTimer;
    expect(running.startedBy).toBe(`claude-agent (task #${taskId})`);
    const stopped = (await call(claude, "stop_timer", { taskId, note: "Looked" })).data;
    expect(stopped.minutes).toBe(0);
    expect((await call(claude, "stop_timer", { taskId, note: "x" })).text).toContain(
      "timer_not_running",
    );
    expect((await call(claude, "stop_timer", { taskId })).failed).toBe(true);

    await post(`/tasks/${taskId}/timer`, {});
    const over = (await call(cursor, "start_timer", { taskId })).data;
    expect(over).toMatchObject({ alreadyRunning: true, startedBy: "user" });
    expect(over.message).not.toContain("note");
    const noted = (await call(cursor, "start_timer", { taskId, note: "Looking" })).data;
    expect(noted.message).toContain("Your note wasn't saved: give it to stop_timer.");
    await call(cursor, "stop_timer", { taskId, note: "Done" });
    await call(cursor, "start_timer", { taskId });
    expect((await getTask(taskId)).timeEntries[0].agent).toBe(`mcp-agent Cursor (task #${taskId})`);
    const byAgent = (await api().get("/api/task-events?madeBy=agent").expect(200)).body.items;
    expect(byAgent.map((event: { sender: string }) => event.sender)).toContain(
      `mcp-agent Cursor (task #${taskId})`,
    );
  });

  it("takes the agent's name from the X-Work-Hub-Agent header first", async () => {
    const bridge = await connect("some-bridge", { "X-Work-Hub-Agent": "Claude <Desktop>" });
    const task = await createTask();
    await call(bridge, "add_note", { taskId: task.id, label: "Plan", body: "A" });
    expect((await getTask(task.id)).events.at(-1).sender).toBe(`claude-agent (task #${task.id})`);
  });

  it("logs each call, and a refused one as a warning", async () => {
    test = await startApp({ LOG_LEVEL: "debug" }, true);
    const lines: string[] = [];
    const keep = (line: unknown) => void lines.push(String(line));
    vi.spyOn(console, "log").mockImplementation(keep);
    vi.spyOn(console, "warn").mockImplementation(keep);
    vi.spyOn(console, "error").mockImplementation(keep);
    cleanups.push(() => {
      vi.restoreAllMocks();
      setLogLevel("info");
    });
    const client = await connect();
    await call(client, "get_task", { id: 999 });
    await call(client, "list_clients", { search: "x".repeat(200) });
    expect(lines.join("\n")).toMatch(
      /WARN .*MCP get_task \{"id":999\} \(.* ms, by claude-agent \(task #999\)\) \w*not_found: /,
    );
    expect(lines.join("\n")).toMatch(/DEBUG .*MCP list_clients .*… \(213 characters\)/);
  });

  it("answers that it's off, and works again when switched on", async () => {
    expect((await api().get("/api/mcp").expect(200)).body).toEqual({
      enabled: true,
      url: "http://127.0.0.1:4310/mcp",
      database: "live",
    });
    await api().patch("/api/settings").send({ mcpEnabled: false }).expect(200);
    expect((await api().get("/api/mcp")).body.enabled).toBe(false);
    const res = await legacy("tools/list", {}).expect(503);
    expect(res.body.error.code).toBe("mcp_off");
    await expect(connect()).rejects.toThrow();

    await api().patch("/api/settings").send({ mcpEnabled: true }).expect(200);
    await legacy("tools/list", {}).expect(200);
  });

  it("refuses other web pages and other host names", async () => {
    const foreign = await legacy("tools/list", {}, { Origin: "http://evil.example" }).expect(403);
    expect(foreign.body.error.code).toBe("origin_not_allowed");
    await legacy("tools/list", {}, { Origin: "null" }).expect(403);
    for (const origin of ["http://localhost:5310", "http://127.0.0.1:4310", "http://[::1]:1"]) {
      await legacy("tools/list", {}, { Origin: origin }).expect(200);
    }
    const host = await legacy("tools/list", {}, { Host: "evil.example" }).expect(403);
    expect(host.body.error.code).toBe("host_not_allowed");
  });
});
