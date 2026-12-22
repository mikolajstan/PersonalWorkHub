import { APP_CLIENT_HEADER, describeTaskEvent, type TaskEvent } from "@workhub/shared";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setChangeLogging } from "../src/lib/log";
import { createTestApp } from "./helpers";

let test: ReturnType<typeof createTestApp>;
beforeEach(() => {
  test = createTestApp();
});
afterEach(() => {
  setChangeLogging(false);
  vi.restoreAllMocks();
  test.sqlite.close();
});

const api = () => request(test.app);

async function createTask(body: Record<string, unknown> = { title: "Audit the shop" }) {
  const res = await api().post("/api/tasks").send(body);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body;
}

async function createClient(name: string) {
  return (await api().post("/api/clients").send({ name, groupId: 1 }).expect(201)).body;
}

type Event = Pick<TaskEvent, "type" | "field" | "fromValue" | "toValue">;

/** The task's history after "Created", without ids and times. */
async function changes(taskId: number): Promise<Event[]> {
  const { events } = (await api().get(`/api/tasks/${taskId}`).expect(200)).body;
  return events.slice(1).map(({ type, field, fromValue, toValue }: TaskEvent) => ({
    type,
    field,
    fromValue,
    toValue,
  }));
}

/** The words for each of the task's history entries, as the task panel shows them. */
async function described(taskId: number): Promise<string[]> {
  const { events } = (await api().get(`/api/tasks/${taskId}`).expect(200)).body;
  return events.map((event: TaskEvent) =>
    describeTaskEvent(event, {
      statusLabel: (key) => key,
      dateTime: (iso) => iso.slice(0, 16),
      date: (day) => day,
    }),
  );
}

describe("task history", () => {
  it("records changed fields, with clients by name", async () => {
    const acme = await createClient("Acme");
    const globex = await createClient("Globex");
    const task = await createTask({ title: "Fix the header", clientId: acme.id });
    const alert = new Date(Date.now() + 3_600_000).toISOString();

    await api()
      .patch(`/api/tasks/${task.id}`)
      .send({
        title: "Fix the footer",
        priority: "high",
        dueDate: "2026-12-24",
        remindAt: alert,
        clientId: globex.id,
        agentAllowed: true,
        externalUrl: "https://crm.example.com/1",
      })
      .expect(200);

    expect(await changes(task.id)).toEqual([
      {
        type: "field_changed",
        field: "title",
        fromValue: "Fix the header",
        toValue: "Fix the footer",
      },
      { type: "field_changed", field: "priority", fromValue: "none", toValue: "high" },
      { type: "field_changed", field: "dueDate", fromValue: null, toValue: "2026-12-24" },
      { type: "field_changed", field: "remindAt", fromValue: null, toValue: alert },
      { type: "field_changed", field: "client", fromValue: "Acme", toValue: "Globex" },
      {
        type: "field_changed",
        field: "externalUrl",
        fromValue: null,
        toValue: "https://crm.example.com/1",
      },
      { type: "field_changed", field: "agentAllowed", fromValue: "false", toValue: "true" },
    ]);
    expect((await described(task.id)).slice(1)).toEqual([
      'Renamed from "Fix the header" to "Fix the footer"',
      "Priority changed from None to High",
      "Due date set to 2026-12-24",
      `Alert set to ${alert.slice(0, 16)}`,
      'Client changed from "Acme" to "Globex"',
      "CRM link set to https://crm.example.com/1",
      "Marked as one an agent can do",
    ]);
  });

  it("leaves out fields sent with the value they already have", async () => {
    const task = await createTask({ title: "Same", priority: "low" });
    await api()
      .patch(`/api/tasks/${task.id}`)
      .send({ title: "Same", priority: "low", agentAllowed: false, dueDate: null })
      .expect(200);
    expect(await changes(task.id)).toEqual([]);
  });

  it("records tags added and removed, but not the ones a new task starts with", async () => {
    const task = await createTask({ title: "Tagged", tags: ["SEO", "Urgent"] });
    expect(await changes(task.id)).toEqual([]);

    await api()
      .patch(`/api/tasks/${task.id}`)
      .send({ tags: ["SEO", "Content"] })
      .expect(200);
    expect(await changes(task.id)).toEqual([
      { type: "tag_added", field: null, fromValue: null, toValue: "Content" },
      { type: "tag_removed", field: null, fromValue: "Urgent", toValue: null },
    ]);
  });

  it("records a subtask on its parent, and a move to another parent", async () => {
    const parent = await createTask({ title: "Launch the shop" });
    const other = await createTask({ title: "Redesign" });
    const subtask = await createTask({ title: "Write copy", parentId: parent.id });
    expect(await changes(parent.id)).toEqual([
      { type: "subtask_added", field: null, fromValue: null, toValue: "Write copy" },
    ]);

    await api().patch(`/api/tasks/${subtask.id}`).send({ parentId: other.id }).expect(200);
    expect(await changes(subtask.id)).toEqual([
      { type: "field_changed", field: "parent", fromValue: "Launch the shop", toValue: "Redesign" },
    ]);
    expect(await changes(other.id)).toEqual([
      { type: "subtask_added", field: null, fromValue: null, toValue: "Write copy" },
    ]);
  });

  it("records notes and their entries", async () => {
    const task = await createTask();
    const note = (
      await api()
        .post(`/api/tasks/${task.id}/notes`)
        .send({ label: "Findings", body: "Slow images" })
        .expect(201)
    ).body;
    await api().patch(`/api/task-notes/${note.id}`).send({ label: "Audit" }).expect(200);
    await api().patch(`/api/task-notes/${note.id}`).send({ position: 5 }).expect(200);
    const entry = (
      await api().post(`/api/task-notes/${note.id}/entries`).send({ body: "Fixed" }).expect(201)
    ).body;
    await api().patch(`/api/task-note-entries/${entry.id}`).send({ body: "Fixed!" }).expect(200);
    await api().delete(`/api/task-note-entries/${entry.id}`).expect(200);
    await api().post(`/api/task-note-entries/${entry.id}/restore`).expect(200);
    await api().delete(`/api/task-notes/${note.id}`).expect(200);
    await api().post(`/api/task-notes/${note.id}/restore`).expect(200);

    expect((await described(task.id)).slice(1)).toEqual([
      'Note "Findings" added',
      'Note "Findings" renamed to "Audit"',
      'Entry added to the note "Audit"',
      'Entry edited in the note "Audit"',
      'Entry deleted from the note "Audit"',
      'Entry restored in the note "Audit"',
      'Note "Audit" deleted',
      'Note "Audit" restored',
    ]);
  });

  it("records checklist steps, but not their order", async () => {
    const task = await createTask({ title: "Deploy", checklist: ["Backup"] });
    const step = (
      await api().post(`/api/tasks/${task.id}/checklist`).send({ text: "Test" }).expect(201)
    ).body;
    await api().patch(`/api/checklist-items/${step.id}`).send({ text: "Test it" }).expect(200);
    await api().patch(`/api/checklist-items/${step.id}`).send({ done: true }).expect(200);
    await api().patch(`/api/checklist-items/${step.id}`).send({ position: 0 }).expect(200);
    await api().patch(`/api/checklist-items/${step.id}`).send({ done: false }).expect(200);
    await api().delete(`/api/checklist-items/${step.id}`).expect(204);

    expect((await described(task.id)).slice(1)).toEqual([
      'Checklist step "Test" added',
      'Checklist step "Test" changed to "Test it"',
      'Checklist step "Test it" done',
      'Checklist step "Test it" not done any more',
      'Checklist step "Test it" removed',
    ]);
  });
});

describe("GET /api/task-events", () => {
  it("lists the latest changes to all tasks, newest first, a page at a time", async () => {
    const parent = await createTask({ title: "Launch the shop" });
    const subtask = await createTask({ title: "Write copy", parentId: parent.id });
    await api().patch(`/api/tasks/${subtask.id}`).send({ status: "in_progress" }).expect(200);

    const all = (await api().get("/api/task-events").expect(200)).body;
    expect(all.total).toBe(4);
    expect(all.items[0]).toMatchObject({
      taskId: subtask.id,
      taskTitle: "Write copy",
      parentTitle: "Launch the shop",
      type: "status_changed",
      fromStatus: "todo",
      toStatus: "in_progress",
    });
    expect(all.items.map((item: { type: string }) => item.type)).toEqual([
      "status_changed",
      "subtask_added",
      "created",
      "created",
    ]);

    const page = (await api().get(`/api/task-events?limit=2&beforeId=${all.items[1].id}`)).body;
    expect(page.items.map((item: { id: number }) => item.id)).toEqual([
      all.items[2].id,
      all.items[3].id,
    ]);

    const one = (await api().get(`/api/task-events?taskId=${parent.id}`)).body;
    expect(one.total).toBe(2);
    expect(one.items[0]).toMatchObject({ type: "subtask_added", parentTitle: null });
  });

  it("says who made each change, and filters by who, kind and time, a numbered page at a time (#67)", async () => {
    const task = (
      await api()
        .post("/api/tasks")
        .set(APP_CLIENT_HEADER, "web")
        .send({ title: "Fix the header" })
        .expect(201)
    ).body;
    await api()
      .patch(`/api/tasks/${task.id}`)
      .set("User-Agent", "claude-agent (task #1)")
      .send({ status: "in_progress" })
      .expect(200);
    await api()
      .post(`/api/tasks/${task.id}/checklist`)
      .set("User-Agent", "curl/8.7.1")
      .send({ text: "Check Safari" })
      .expect(201);

    const list = async (query: string) =>
      (await api().get(`/api/task-events${query}`).expect(200)).body;
    const all = await list("");
    expect(all.items.map((item: TaskEvent) => [item.type, item.sender])).toEqual([
      ["checklist_added", "curl/8.7.1"],
      ["status_changed", "claude-agent (task #1)"],
      ["created", "the app"],
    ]);
    // The task's own history says it too.
    const { events } = (await api().get(`/api/tasks/${task.id}`)).body;
    expect(events[0].sender).toBe("the app");

    const types = (body: { items: TaskEvent[] }) => body.items.map((item) => item.type);
    expect(types(await list("?madeBy=app"))).toEqual(["created"]);
    expect(types(await list("?madeBy=agent"))).toEqual(["status_changed"]);
    expect(types(await list("?madeBy=other"))).toEqual(["checklist_added"]);
    expect(types(await list("?kind=status"))).toEqual(["status_changed"]);
    expect(types(await list("?kind=checklist&madeBy=agent"))).toEqual([]);

    const page = await list("?limit=1&offset=1");
    expect(page.total).toBe(3);
    expect(types(page)).toEqual(["status_changed"]);

    const created = all.items[2].createdAt;
    expect((await list(`?since=${created}`)).total).toBe(3);
    expect((await list(`?until=${created}`)).total).toBe(0);
    expect(
      (await list("?since=2000-01-01T00:00:00.000Z&until=2000-01-02T00:00:00.000Z")).total,
    ).toBe(0);

    await api().get("/api/task-events?kind=everything").expect(400);
  });

  it("counts an agent that came through the MCP server as an agent", async () => {
    const task = await createTask();
    await api()
      .patch(`/api/tasks/${task.id}`)
      .set("User-Agent", "mcp-agent cursor (task #1)")
      .send({ status: "in_progress" })
      .expect(200);
    const list = async (madeBy: string) =>
      (await api().get(`/api/task-events?madeBy=${madeBy}`).expect(200)).body.items;
    expect(await list("agent")).toMatchObject([{ sender: "mcp-agent cursor (task #1)" }]);
    expect((await list("other")).map((item: TaskEvent) => item.type)).toEqual(["created"]);
  });
});

describe("the server log", () => {
  it("gets a line for each saved change, and none for a refused one", async () => {
    const lines: string[] = [];
    vi.spyOn(console, "log").mockImplementation((line: string) => lines.push(line));
    vi.stubEnv("NO_COLOR", "1");
    setChangeLogging(true);

    const task = await createTask({ title: "Fix the header" });
    await api().patch(`/api/tasks/${task.id}`).send({ status: "waiting" }).expect(200);
    // Refused in the middle of the change: the status was already changed, then rolled back.
    await api()
      .patch(`/api/tasks/${task.id}`)
      .send({ status: "in_progress", closeOpenSubtasks: true })
      .expect(400);
    await api().post(`/api/tasks/${task.id}/checklist`).send({ text: "Check Safari" }).expect(201);

    expect(lines.map((line) => line.replace(/^\[[^\]]+\] /, ""))).toEqual([
      `INFO  Task     #${task.id} "Fix the header": Created as To do (by an unnamed program)`,
      `INFO  Task     #${task.id} "Fix the header": Status changed from To do to Waiting (by an unnamed program)`,
      `INFO  Task     #${task.id} "Fix the header": Checklist step "Check Safari" added (by an unnamed program)`,
    ]);
    vi.unstubAllEnvs();
  });
});

describe("describeTaskEvent", () => {
  const options = {
    statusLabel: (key: string) => key,
    dateTime: (iso: string) => iso,
    date: (d: string) => d,
  };
  const event = (values: Partial<TaskEvent>): TaskEvent => ({
    id: 1,
    taskId: 1,
    type: "field_changed",
    fromStatus: null,
    toStatus: null,
    field: null,
    fromValue: null,
    toValue: null,
    sender: null,
    createdAt: "2026-12-10T20:00:00.000Z",
    ...values,
  });

  it("says when a value is cleared, and cuts long text", () => {
    expect(describeTaskEvent(event({ field: "dueDate", fromValue: "2026-12-24" }), options)).toBe(
      "Due date cleared (was 2026-12-24)",
    );
    expect(describeTaskEvent(event({ field: "parent", fromValue: "Launch" }), options)).toBe(
      'No longer a subtask of "Launch"',
    );
    const long = "x".repeat(100);
    expect(describeTaskEvent(event({ type: "tag_added", toValue: long }), options)).toBe(
      `Tag "${"x".repeat(79)}…" added`,
    );
  });
});
