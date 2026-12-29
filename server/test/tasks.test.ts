import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addDays, localDate } from "../src/lib/time";
import { getAgentTask, getChatEffort, rememberAgentChat } from "../src/services/agent-chats";
import { createTestApp } from "./helpers";

let test: ReturnType<typeof createTestApp>;
beforeEach(() => {
  test = createTestApp();
});
afterEach(() => test.sqlite.close());

const api = () => request(test.app);

async function createTask(body: Record<string, unknown>) {
  const res = await api().post("/api/tasks").send(body);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body;
}

async function setStatus(id: number, status: string) {
  const res = await api().patch(`/api/tasks/${id}`).send({ status });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body;
}

describe("creating tasks", () => {
  it("needs only a title, and records when it was created", async () => {
    const task = await createTask({ title: "Write the spec" });

    expect(task).toMatchObject({
      title: "Write the spec",
      status: "todo",
      priority: "none",
      clientId: null,
      startedAt: null,
      endedAt: null,
      tags: [],
      checklist: [],
      subtasks: [],
      isStuck: false,
    });
    expect(task.events).toEqual([expect.objectContaining({ type: "created", toStatus: "todo" })]);
  });

  it("rejects invalid input with the reasons", async () => {
    const res = await api()
      .post("/api/tasks")
      .send({ title: "", dueDate: "1.12.2026", externalUrl: "ftp://example.com" })
      .expect(400);

    const paths = res.body.error.details.map((d: { path: string }) => d.path);
    expect(paths).toEqual(expect.arrayContaining(["title", "dueDate", "externalUrl"]));
  });

  it("stores alert times in UTC", async () => {
    const task = await createTask({ title: "Call", remindAt: "2099-12-01T09:30:00+01:00" });
    expect(task.remindAt).toBe("2099-12-01T08:30:00.000Z");
  });

  it("refuses an alert time in the past", async () => {
    const res = await api()
      .post("/api/tasks")
      .send({ title: "Too late", remindAt: "2026-01-01T09:00:00+01:00" })
      .expect(400);
    expect(res.body.error.code).toBe("alert_in_past");
  });

  it("can start with a checklist and tags", async () => {
    const task = await createTask({
      title: "Launch",
      checklist: ["Backup", "Deploy"],
      tags: ["SEO", "urgent"],
    });
    expect(task.checklist.map((item: { text: string }) => item.text)).toEqual(["Backup", "Deploy"]);
    expect(task.checklistProgress).toEqual({ done: 0, total: 2 });
    expect(task.tags.map((tag: { name: string }) => tag.name)).toEqual(["SEO", "urgent"]);
  });

  it("can start with notes, as part of Created", async () => {
    const task = await createTask({
      title: "Fix the header",
      notes: [
        { label: "Description", body: "  It overlaps the logo on phones.  " },
        { label: "Access", body: "FTP in the passport" },
      ],
    });
    expect(
      task.notes.map((note: { label: string; position: number; entries: { body: string }[] }) => [
        note.label,
        note.position,
        note.entries.map((entry) => entry.body),
      ]),
    ).toEqual([
      ["Description", 1, ["It overlaps the logo on phones."]],
      ["Access", 2, ["FTP in the passport"]],
    ]);
    expect(task.events.map((event: { type: string }) => event.type)).toEqual(["created"]);
  });

  it("refuses a note without a label or text", async () => {
    await api()
      .post("/api/tasks")
      .send({ title: "Fix", notes: [{ label: "Description", body: " " }] })
      .expect(400);
    expect((await api().get("/api/tasks").expect(200)).body.total).toBe(0);
  });
});

describe("status changes", () => {
  it("records started and ended times and the history automatically", async () => {
    const { id } = await createTask({ title: "Fix header" });

    const started = await setStatus(id, "in_progress");
    expect(started.startedAt).not.toBeNull();
    expect(started.endedAt).toBeNull();

    const waiting = await setStatus(id, "waiting");
    expect(waiting.startedAt).toBe(started.startedAt); // kept

    const done = await setStatus(id, "done");
    expect(done.endedAt).not.toBeNull();

    const reopened = await setStatus(id, "todo");
    expect(reopened.endedAt).toBeNull(); // cleared when reopened
    expect(reopened.startedAt).toBe(started.startedAt);

    expect(reopened.events.map((e: { toStatus: string }) => e.toStatus)).toEqual([
      "todo",
      "in_progress",
      "waiting",
      "done",
      "todo",
    ]);
  });

  it("keeps the first end time when moving from done to cancelled", async () => {
    const { id } = await createTask({ title: "Old idea", status: "done" });
    const done = (await api().get(`/api/tasks/${id}`)).body;
    const cancelled = await setStatus(id, "cancelled");
    expect(cancelled.endedAt).toBe(done.endedAt);
  });

  it("has no way to delete a task: cancel it instead", async () => {
    const { id } = await createTask({ title: "Mistake" });
    const res = await api().delete(`/api/tasks/${id}`).expect(404);
    expect(res.body.error.code).toBe("not_found");
  });
});

describe("clients and projects on tasks", () => {
  async function clientWithProject(name: string) {
    const { body: client } = await api().post("/api/clients").send({ name });
    const { body: project } = await api()
      .post("/api/projects")
      .send({ clientId: client.id, name: `${name} site` });
    return { client, project };
  }

  it("fills in the client from the project", async () => {
    const { client, project } = await clientWithProject("Acme");
    const task = await createTask({ title: "Fix", projectId: project.id });
    expect(task).toMatchObject({
      clientId: client.id,
      clientName: "Acme",
      projectId: project.id,
      projectName: "Acme site",
    });
  });

  it("refuses a project that belongs to another client", async () => {
    const acme = await clientWithProject("Acme");
    const other = await clientWithProject("Other");

    const res = await api()
      .post("/api/tasks")
      .send({ title: "Fix", clientId: acme.client.id, projectId: other.project.id })
      .expect(400);
    expect(res.body.error.code).toBe("project_client_mismatch");

    // Changing only the client of a task that has a project is refused too...
    const task = await createTask({ title: "Fix", projectId: acme.project.id });
    const moved = await api().patch(`/api/tasks/${task.id}`).send({ clientId: other.client.id });
    expect(moved.status).toBe(400);
    // ...unless the project is cleared at the same time.
    const ok = await api()
      .patch(`/api/tasks/${task.id}`)
      .send({ clientId: other.client.id, projectId: null })
      .expect(200);
    expect(ok.body).toMatchObject({ clientId: other.client.id, projectId: null });
  });

  it("won't assign a deleted client", async () => {
    const { client } = await clientWithProject("Gone");
    await api().delete(`/api/clients/${client.id}`);
    const res = await api()
      .post("/api/tasks")
      .send({ title: "x", clientId: client.id })
      .expect(400);
    expect(res.body.error.code).toBe("client_deleted");
  });
});

describe("subtasks", () => {
  it("inherit the parent's client and project, and count towards its progress", async () => {
    const { body: client } = await api().post("/api/clients").send({ name: "Acme" });
    const parent = await createTask({ title: "Launch", clientId: client.id });
    const child = await createTask({ title: "Backup", parentId: parent.id });
    await createTask({ title: "Deploy", parentId: parent.id });
    await setStatus(child.id, "done");

    expect(child.clientId).toBe(client.id);
    const detail = (await api().get(`/api/tasks/${parent.id}`)).body;
    expect(detail.subtasks.map((t: { title: string }) => t.title)).toEqual(["Backup", "Deploy"]);
    expect(detail.subtaskProgress).toEqual({ done: 1, cancelled: 0, total: 2 });
    expect((await api().get(`/api/tasks/${child.id}`)).body.parent).toEqual({
      id: parent.id,
      title: "Launch",
    });
  });

  it("are only one level deep", async () => {
    const parent = await createTask({ title: "Parent" });
    const child = await createTask({ title: "Child", parentId: parent.id });

    const grandchild = await api().post("/api/tasks").send({ title: "x", parentId: child.id });
    expect(grandchild.status).toBe(400);
    expect(grandchild.body.error.code).toBe("invalid_parent");

    const other = await createTask({ title: "Other" });
    const parentIntoChild = await api()
      .patch(`/api/tasks/${parent.id}`)
      .send({ parentId: other.id });
    expect(parentIntoChild.status).toBe(400);
  });

  it("are left out of lists unless asked for", async () => {
    const parent = await createTask({ title: "Parent" });
    await createTask({ title: "Child", parentId: parent.id });

    expect((await api().get("/api/tasks")).body.total).toBe(1);
    expect((await api().get("/api/tasks?includeSubtasks=true")).body.total).toBe(2);
  });

  it("can be listed for one parent, in their panel order, with the parent's title", async () => {
    const parent = await createTask({ title: "Launch" });
    await createTask({ title: "Other parent" });
    const first = await createTask({ title: "First", parentId: parent.id, priority: "low" });
    await createTask({ title: "Second", parentId: parent.id, priority: "high" });
    await api().patch(`/api/tasks/${first.id}`).send({ position: 5 }).expect(200);

    const res = await api().get(`/api/tasks?parentId=${parent.id}&view=all&sort=position`);
    expect(res.body.items.map((t: { title: string }) => t.title)).toEqual(["Second", "First"]);
    expect(res.body.items[0].parentTitle).toBe("Launch");
    expect((await api().get(`/api/tasks/${parent.id}`)).body.parentTitle).toBeNull();
  });

  it("make their parent as urgent as the most urgent open one", async () => {
    await createTask({ title: "Medium task", priority: "medium" });
    const parent = await createTask({ title: "Parent", priority: "low" });
    const urgent = await createTask({
      title: "Urgent part",
      parentId: parent.id,
      priority: "high",
    });
    await createTask({ title: "Small part", parentId: parent.id, priority: "low" });

    let list = (await api().get("/api/tasks")).body.items;
    expect(list.map((t: { title: string }) => t.title)).toEqual(["Parent", "Medium task"]);
    expect(list[0]).toMatchObject({ priority: "low", effectivePriority: "high" });

    // Once the urgent subtask is done, the parent goes back to its own priority.
    await setStatus(urgent.id, "done");
    list = (await api().get("/api/tasks")).body.items;
    expect(list.map((t: { title: string }) => t.title)).toEqual(["Medium task", "Parent"]);
    expect(list[1]).toMatchObject({ priority: "low", effectivePriority: "low" });
  });

  it("make their parent as due as the earliest open one", async () => {
    await createTask({ title: "Due on the 10th", dueDate: "2026-12-10" });
    const parent = await createTask({ title: "Parent", dueDate: "2026-12-20" });
    await createTask({ title: "Undated" });
    const soon = await createTask({
      title: "Due part",
      parentId: parent.id,
      dueDate: "2026-12-05",
    });
    await createTask({ title: "Undated part", parentId: parent.id });
    const titles = (items: { title: string }[]) => items.map((t) => t.title);

    for (const sort of ["smart", "due"]) {
      const { items } = (await api().get(`/api/tasks?sort=${sort}`)).body;
      expect(titles(items)).toEqual(["Parent", "Due on the 10th", "Undated"]);
      expect(items[0]).toMatchObject({ dueDate: "2026-12-20", effectiveDueDate: "2026-12-05" });
      expect(items[2]).toMatchObject({ dueDate: null, effectiveDueDate: null });
    }

    // Once that subtask is done, the parent goes back to its own due date.
    await setStatus(soon.id, "done");
    const { items } = (await api().get("/api/tasks")).body;
    expect(titles(items)).toEqual(["Due on the 10th", "Parent", "Undated"]);
    expect(items[1].effectiveDueDate).toBe("2026-12-20");
  });

  it("stay open when their task closes, and are then listed on their own in Open", async () => {
    const parent = await createTask({ title: "Launch" });
    await createTask({ title: "Write copy", parentId: parent.id });
    await createTask({ title: "Other task" });
    const titles = (body: { items: { title: string }[] }) => body.items.map((t) => t.title);

    expect(titles((await api().get("/api/tasks")).body)).toEqual(["Other task", "Launch"]);

    await setStatus(parent.id, "done");
    const open = (await api().get("/api/tasks")).body;
    expect(titles(open)).toEqual(["Other task", "Write copy"]);
    expect(open.items[1].parentTitle).toBe("Launch");
    // Other views still show it only under its parent.
    expect(titles((await api().get("/api/tasks?view=all")).body)).toEqual(["Other task", "Launch"]);
  });

  it("can be closed together with their task", async () => {
    const parent = await createTask({ title: "Launch" });
    const open = await createTask({ title: "Write copy", parentId: parent.id });
    const started = await createTask({ title: "Design", parentId: parent.id });
    await setStatus(started.id, "in_progress");
    const cancelled = await createTask({ title: "Video", parentId: parent.id });
    await setStatus(cancelled.id, "cancelled");

    const res = await api()
      .patch(`/api/tasks/${parent.id}`)
      .send({ status: "done", closeOpenSubtasks: true })
      .expect(200);
    // The cancelled one keeps its status, and isn't counted as done (#69).
    expect(res.body.subtaskProgress).toEqual({ done: 2, cancelled: 1, total: 3 });
    const statuses = Object.fromEntries(
      res.body.subtasks.map((t: { title: string; status: string }) => [t.title, t.status]),
    );
    // Already closed subtasks keep their status.
    expect(statuses).toEqual({ "Write copy": "done", Design: "done", Video: "cancelled" });

    const subtask = (await api().get(`/api/tasks/${open.id}`)).body;
    expect(subtask.endedAt).not.toBeNull();
    expect(subtask.events.at(-1)).toMatchObject({
      type: "status_changed",
      fromStatus: "todo",
      toStatus: "done",
    });
  });

  it("close with the task's status, also when it was closed earlier", async () => {
    const parent = await createTask({ title: "Launch" });
    const child = await createTask({ title: "Write copy", parentId: parent.id });
    await setStatus(parent.id, "cancelled");

    await api().patch(`/api/tasks/${parent.id}`).send({ closeOpenSubtasks: true }).expect(200);
    expect((await api().get(`/api/tasks/${child.id}`)).body.status).toBe("cancelled");
  });

  it("can't be closed through a task that stays open", async () => {
    const parent = await createTask({ title: "Launch" });
    const child = await createTask({ title: "Write copy", parentId: parent.id });

    const res = await api()
      .patch(`/api/tasks/${parent.id}`)
      .send({ status: "in_progress", closeOpenSubtasks: true })
      .expect(400);
    expect(res.body.error.code).toBe("subtasks_need_closed_task");
    // Nothing changed, not even the task's own status.
    expect((await api().get(`/api/tasks/${parent.id}`)).body.status).toBe("todo");
    expect((await api().get(`/api/tasks/${child.id}`)).body.status).toBe("todo");
  });
});

describe("tags", () => {
  it("are created from names, reused whatever the case, and replaced on update", async () => {
    const first = await createTask({ title: "A", tags: ["SEO"] });
    const second = await createTask({ title: "B", tags: ["seo", "Backups"] });
    expect(second.tags.map((t: { id: number }) => t.id)).toContain(first.tags[0].id);

    const updated = await api()
      .patch(`/api/tasks/${second.id}`)
      .send({ tags: ["Backups"] })
      .expect(200);
    expect(updated.body.tags.map((t: { name: string }) => t.name)).toEqual(["Backups"]);

    const list = (await api().get("/api/tags")).body.items;
    // In the order they were made: a new tag goes last.
    expect(list.map((t: { name: string; taskCount: number }) => [t.name, t.taskCount])).toEqual([
      ["SEO", 1],
      ["Backups", 1],
    ]);
  });

  it("keep the order set by dragging, and new ones go last", async () => {
    await createTask({ title: "Tagged", tags: ["beta", "Alpha"] });
    const names = async () =>
      (await api().get("/api/tags")).body.items.map((tag: { name: string }) => tag.name);
    expect(await names()).toEqual(["beta", "Alpha"]);

    const { body } = await api().get("/api/tags");
    const alpha = body.items.find((tag: { name: string }) => tag.name === "Alpha");
    await api().patch(`/api/tags/${alpha.id}`).send({ position: 0 }).expect(200);
    expect(await names()).toEqual(["Alpha", "beta"]);
    await api().post("/api/tags").send({ name: "Gamma" }).expect(201);
    expect(await names()).toEqual(["Alpha", "beta", "Gamma"]);
  });

  it("disappear from tasks when deleted and come back when restored", async () => {
    const task = await createTask({ title: "A", tags: ["SEO"] });
    const tagId = task.tags[0].id;

    await api().delete(`/api/tags/${tagId}`).expect(200);
    expect((await api().get(`/api/tasks/${task.id}`)).body.tags).toEqual([]);

    await api().post(`/api/tags/${tagId}/restore`).expect(200);
    expect((await api().get(`/api/tasks/${task.id}`)).body.tags).toHaveLength(1);
  });
});

describe("checklist", () => {
  it("adds, ticks and removes lines", async () => {
    const task = await createTask({ title: "Launch" });

    const { body: item } = await api()
      .post(`/api/tasks/${task.id}/checklist`)
      .send({ text: "Backup" })
      .expect(201);
    await api().post(`/api/tasks/${task.id}/checklist`).send({ text: "Deploy" }).expect(201);

    const ticked = await api()
      .patch(`/api/checklist-items/${item.id}`)
      .send({ done: true })
      .expect(200);
    expect(ticked.body.doneAt).not.toBeNull();

    let detail = (await api().get(`/api/tasks/${task.id}`)).body;
    expect(detail.checklistProgress).toEqual({ done: 1, total: 2 });
    expect(detail.updatedAt > task.updatedAt).toBe(true);

    await api().delete(`/api/checklist-items/${item.id}`).expect(204);
    detail = (await api().get(`/api/tasks/${task.id}`)).body;
    expect(detail.checklist.map((i: { text: string }) => i.text)).toEqual(["Deploy"]);
  });
});

describe("listing tasks", () => {
  const titles = (res: request.Response) => res.body.items.map((t: { title: string }) => t.title);
  const today = localDate();

  it("shows open tasks by default, most important first", async () => {
    await createTask({ title: "Low", priority: "low" });
    await createTask({ title: "High", priority: "high" });
    await createTask({ title: "Finished", priority: "high", status: "done" });

    expect(titles(await api().get("/api/tasks"))).toEqual(["High", "Low"]);
    expect(titles(await api().get("/api/tasks?view=closed"))).toEqual(["Finished"]);
  });

  it("keeps cancelled tasks out of the done view, in a view of their own (#69)", async () => {
    await createTask({ title: "Finished", status: "done" });
    await createTask({ title: "Dropped", status: "cancelled" });

    expect(titles(await api().get("/api/tasks?view=done"))).toEqual(["Finished"]);
    expect(titles(await api().get("/api/tasks?view=cancelled"))).toEqual(["Dropped"]);
    expect(titles(await api().get("/api/tasks?view=closed")).sort()).toEqual([
      "Dropped",
      "Finished",
    ]);
  });

  it("lists a subtask on its own when its parent isn't in the view", async () => {
    const open = await createTask({ title: "Open parent" });
    await createTask({ title: "Done under open", parentId: open.id, status: "done" });
    await createTask({ title: "Dropped under open", parentId: open.id, status: "cancelled" });
    const done = await createTask({ title: "Done parent", status: "done" });
    await createTask({ title: "Done under done", parentId: done.id, status: "done" });
    await createTask({ title: "Open under done", parentId: done.id });

    // Under a parent in the view, a subtask is shown with it, not as a row of its own.
    expect(titles(await api().get("/api/tasks?view=open")).sort()).toEqual([
      "Open parent",
      "Open under done",
    ]);
    expect(titles(await api().get("/api/tasks?view=done")).sort()).toEqual([
      "Done parent",
      "Done under open",
    ]);
    expect(titles(await api().get("/api/tasks?view=cancelled"))).toEqual(["Dropped under open"]);
    expect(titles(await api().get("/api/tasks?view=closed")).sort()).toEqual([
      "Done parent",
      "Done under open",
      "Dropped under open",
    ]);
    expect(titles(await api().get("/api/tasks?view=all")).sort()).toEqual([
      "Done parent",
      "Open parent",
    ]);
  });

  it("has today and upcoming views based on the due date", async () => {
    await createTask({ title: "Overdue", dueDate: addDays(today, -2) });
    await createTask({ title: "Today", dueDate: today });
    await createTask({ title: "Next week", dueDate: addDays(today, 5) });
    await createTask({ title: "Later", dueDate: addDays(today, 30) });

    expect(titles(await api().get(`/api/tasks?view=today&today=${today}`))).toEqual([
      "Overdue",
      "Today",
    ]);
    expect(titles(await api().get(`/api/tasks?view=upcoming&today=${today}`))).toEqual([
      "Next week",
    ]);
  });

  it("finds tasks stuck in progress or waiting for 14 days", async () => {
    const old = await createTask({ title: "Forgotten", status: "in_progress" });
    const waiting = await createTask({ title: "Waiting on client", status: "waiting" });
    await createTask({ title: "Fresh", status: "in_progress" });
    const longAgo = new Date(Date.now() - 15 * 24 * 60 * 60 * 1000).toISOString();
    test.sqlite
      .prepare("UPDATE tasks SET status_changed_at = ? WHERE id IN (?, ?)")
      .run(longAgo, old.id, waiting.id);

    const res = await api().get("/api/tasks?view=stuck").expect(200);
    expect(titles(res).sort()).toEqual(["Forgotten", "Waiting on client"]);
    expect(res.body.items.every((t: { isStuck: boolean }) => t.isStuck)).toBe(true);
  });

  it("uses the number of days from the settings", async () => {
    const task = await createTask({ title: "Slow", status: "in_progress" });
    const fourDaysAgo = new Date(Date.now() - 4 * 24 * 60 * 60 * 1000).toISOString();
    test.sqlite
      .prepare("UPDATE tasks SET status_changed_at = ? WHERE id = ?")
      .run(fourDaysAgo, task.id);
    expect(titles(await api().get("/api/tasks?view=stuck"))).toEqual([]);

    await api().patch("/api/settings").send({ stuckAfterDays: 3 }).expect(200);
    expect(titles(await api().get("/api/tasks?view=stuck"))).toEqual(["Slow"]);
    expect((await api().get(`/api/tasks/${task.id}`)).body.isStuck).toBe(true);
  });

  it("lists tasks with an alert, earliest first", async () => {
    await createTask({ title: "Later", remindAt: "2099-12-02T09:00:00+01:00" });
    await createTask({ title: "No alert" });
    await createTask({ title: "Sooner", remindAt: "2099-12-01T09:00:00.000Z" });

    expect(titles(await api().get("/api/tasks?hasAlert=true&sort=alert"))).toEqual([
      "Sooner",
      "Later",
    ]);
    expect(titles(await api().get("/api/tasks?hasAlert=false"))).toEqual(["No alert"]);
  });

  it("takes several values for a filter, and any or all tags", async () => {
    await createTask({ title: "Bug", priority: "high", tags: ["bug"] });
    await createTask({ title: "Urgent bug", priority: "medium", tags: ["bug", "urgent"] });
    await createTask({ title: "Plain", priority: "low" });
    const tags = (await api().get("/api/tags")).body.items as { id: number; name: string }[];
    const bug = tags.find((t) => t.name === "bug")!.id;
    const urgent = tags.find((t) => t.name === "urgent")!.id;

    expect(titles(await api().get("/api/tasks?priority=high&priority=low"))).toEqual([
      "Bug",
      "Plain",
    ]);
    expect(titles(await api().get(`/api/tasks?tagId=${bug}&tagId=${urgent}`))).toEqual([
      "Bug",
      "Urgent bug",
    ]);
    expect(titles(await api().get(`/api/tasks?tagId=${bug}&tagId=${urgent}&tagMatch=all`))).toEqual(
      ["Urgent bug"],
    );
    await api().get("/api/tasks?tagMatch=some").expect(400);
  });

  it("filters by group, client, tag, priority and text", async () => {
    const { body: acme } = await api().post("/api/clients").send({ name: "Acme", groupId: 1 });
    await createTask({ title: "Netivo work", clientId: acme.id, tags: ["SEO"] });
    const own = await createTask({ title: "My own thing", priority: "high" });
    await api()
      .post(`/api/tasks/${own.id}/notes`)
      .send({ label: "Offer", body: "costs 50% less" })
      .expect(201);

    expect(titles(await api().get("/api/tasks?groupId=1"))).toEqual(["Netivo work"]);
    expect(titles(await api().get(`/api/tasks?clientId=${acme.id}`))).toEqual(["Netivo work"]);
    const tagId = (await api().get("/api/tags")).body.items[0].id;
    expect(titles(await api().get(`/api/tasks?tagId=${tagId}`))).toEqual(["Netivo work"]);
    expect(titles(await api().get("/api/tasks?priority=high"))).toEqual(["My own thing"]);
    // Text is found in titles, and in notes' labels and entries.
    expect(titles(await api().get("/api/tasks?q=50%25"))).toEqual(["My own thing"]);
    expect(titles(await api().get("/api/tasks?q=offer"))).toEqual(["My own thing"]);
    expect(titles(await api().get("/api/tasks?q=netivo"))).toEqual(["Netivo work"]);
  });

  it("searches the number, client, project, tags, status, priority, link and dates too", async () => {
    const { body: garett } = await api().post("/api/clients").send({ name: "Garett", groupId: 1 });
    const { body: shop } = await api()
      .post("/api/projects")
      .send({ clientId: garett.id, name: "Webshop" });
    const header = await createTask({
      title: "Fix the header",
      clientId: garett.id,
      projectId: shop.id,
      tags: ["Bug"],
      status: "waiting",
      priority: "high",
      externalUrl: "https://crm.example.com/deal/77",
      dueDate: "2027-03-15",
    });
    await createTask({ title: "Write the offer", remindAt: "2099-06-02T09:00:00+02:00" });
    await createTask({ title: "Something else" });
    const search = async (q: string) =>
      titles(await api().get(`/api/tasks?q=${encodeURIComponent(q)}`));

    expect(await search(`#${header.id}`)).toEqual(["Fix the header"]);
    expect(await search("garett")).toEqual(["Fix the header"]);
    expect(await search("webshop")).toEqual(["Fix the header"]);
    expect(await search("bug")).toEqual(["Fix the header"]);
    expect(await search("waiting")).toEqual(["Fix the header"]);
    expect(await search("high")).toEqual(["Fix the header"]);
    expect(await search("crm.example")).toEqual(["Fix the header"]);
    expect(await search("2027-03")).toEqual(["Fix the header"]);
    expect(await search("15.03")).toEqual(["Fix the header"]);
    expect(await search("15 Mar 2027")).toEqual(["Fix the header"]);
    expect(await search("2.6.2099")).toEqual(["Write the offer"]);
    // Every word must match, each anywhere.
    expect(await search("garett waiting")).toEqual(["Fix the header"]);
    expect(await search("garett offer")).toEqual([]);
  });

  it("filters by several statuses at once", async () => {
    await createTask({ title: "A", status: "waiting" });
    await createTask({ title: "B", status: "done" });
    await createTask({ title: "C" });

    const res = await api().get("/api/tasks?view=all&status=waiting&status=done").expect(200);
    expect(titles(res).sort()).toEqual(["A", "B"]);
  });
});

describe("alert times", () => {
  const minutesFromNow = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();

  it("can't be moved into the past, but a few seconds behind is fine", async () => {
    const task = await createTask({ title: "Call" });

    const res = await api()
      .patch(`/api/tasks/${task.id}`)
      .send({ remindAt: minutesFromNow(-5) })
      .expect(400);
    expect(res.body.error.code).toBe("alert_in_past");

    await api()
      .patch(`/api/tasks/${task.id}`)
      .send({ remindAt: minutesFromNow(-0.2) })
      .expect(200);
  });

  it("lets an alert that has passed stay as it is, or be cleared", async () => {
    const task = await createTask({ title: "Call", remindAt: minutesFromNow(30) });
    const passed = minutesFromNow(-120);
    test.sqlite.prepare("UPDATE tasks SET remind_at = ? WHERE id = ?").run(passed, task.id);

    await api()
      .patch(`/api/tasks/${task.id}`)
      .send({ title: "Call back", remindAt: passed })
      .expect(200);
    const cleared = await api().patch(`/api/tasks/${task.id}`).send({ remindAt: null }).expect(200);
    expect(cleared.body.remindAt).toBeNull();
  });
});

describe("API description", () => {
  it("documents every resource", async () => {
    const { body } = await api().get("/api/openapi.json").expect(200);
    expect(Object.keys(body.paths)).toEqual(
      expect.arrayContaining([
        "/tasks",
        "/tasks/{id}",
        "/tasks/{id}/checklist",
        "/checklist-items/{id}",
        "/clients/{id}/restore",
        "/projects",
        "/groups/{id}",
        "/tags",
      ]),
    );
  });
});

describe("agent flag", () => {
  it("is off by default, set per task, and filters lists", async () => {
    const parent = await createTask({ title: "Write the docs", agentAllowed: true });
    const child = await createTask({ title: "Proofread", parentId: parent.id });
    expect(parent.agentAllowed).toBe(true);
    // Marking a task doesn't cover its subtasks.
    expect(child.agentAllowed).toBe(false);
    await createTask({ title: "Call the client" });

    let res = await api().get("/api/tasks?agentAllowed=true&includeSubtasks=true").expect(200);
    expect(res.body.items.map((t: { title: string }) => t.title)).toEqual(["Write the docs"]);

    await api().patch(`/api/tasks/${child.id}`).send({ agentAllowed: true }).expect(200);
    res = await api().get("/api/tasks?agentAllowed=true&includeSubtasks=true").expect(200);
    expect(res.body.total).toBe(2);
    expect((await api().get("/api/tasks?agentAllowed=false")).body.total).toBe(1);
  });
});

describe("sending a task to an agent", () => {
  it("finds the project's work folder before the client's, and keeps the chat it was sent to", async () => {
    const { body: client } = await api()
      .post("/api/clients")
      .send({ name: "Acme", workFolder: "~/work/acme" });
    const { body: project } = await api()
      .post("/api/projects")
      .send({ clientId: client.id, name: "Shop" });
    const task = await createTask({ title: "Fix it", projectId: project.id });
    expect(task.agentChat).toBeNull();
    expect(getAgentTask(test.db, task.id)).toMatchObject({
      title: "Fix it",
      agentAllowed: false,
      workFolder: "~/work/acme",
      chat: null,
    });

    await api().patch(`/api/projects/${project.id}`).send({ workFolder: "~/work/shop" });
    expect(getAgentTask(test.db, task.id)?.workFolder).toBe("~/work/shop");
    expect(getAgentTask(test.db, 9999)).toBeNull();

    // A task has one chat: sending it again keeps it, and a new chat replaces it.
    const chat = { chatId: "chat-1", folder: "/work/shop", effort: "xhigh" } as const;
    rememberAgentChat(test.db, task.id, chat);
    const first = (await api().get(`/api/tasks/${task.id}`)).body.agentChat;
    expect(first).toMatchObject(chat);
    expect(getChatEffort(test.db, "chat-1")).toBe("xhigh");
    rememberAgentChat(test.db, task.id, chat);
    expect((await api().get(`/api/tasks/${task.id}`)).body.agentChat.startedAt).toBe(
      first.startedAt,
    );
    rememberAgentChat(test.db, task.id, { chatId: "chat-2", folder: "/work/other" });
    expect((await api().get(`/api/tasks/${task.id}`)).body.agentChat).toMatchObject({
      chatId: "chat-2",
      folder: "/work/other",
      effort: null,
    });
    expect(getChatEffort(test.db, "chat-2")).toBeNull();
    expect(getChatEffort(test.db, "chat-1")).toBeNull(); // no longer a task's chat
  });
});

describe("deleting a task permanently (#76)", () => {
  it("only removes a cancelled task, with its subtasks, notes and notifications", async () => {
    const task = await createTask({
      title: "Test task",
      notes: [{ label: "Description", body: "Just a test" }],
      checklist: ["One"],
      tags: ["tmp"],
    });
    const subtask = await createTask({ title: "Test subtask", parentId: task.id });

    const open = await api().delete(`/api/tasks/${task.id}/permanently`).expect(400);
    expect(open.body.error.code).toBe("task_not_cancelled");
    await setStatus(task.id, "cancelled");
    const withOpenSubtask = await api().delete(`/api/tasks/${task.id}/permanently`).expect(400);
    expect(withOpenSubtask.body.error.code).toBe("subtasks_not_cancelled");
    expect(withOpenSubtask.body.error.message).toContain(`#${subtask.id}`);

    await setStatus(subtask.id, "cancelled");
    await api().delete(`/api/tasks/${task.id}/permanently`).expect(204);
    await api().get(`/api/tasks/${task.id}`).expect(404);
    await api().get(`/api/tasks/${subtask.id}`).expect(404);
    expect((await api().get("/api/tasks?view=all")).body.total).toBe(0);
    // The tag stays: it isn't the task's.
    expect((await api().get("/api/tags")).body.items.map((t: { name: string }) => t.name)).toEqual([
      "tmp",
    ]);
    await api().delete(`/api/tasks/${task.id}/permanently`).expect(404);
  });

  it("takes the chat it was sent to with it", async () => {
    const task = await createTask({ title: "Sent to an agent" });
    rememberAgentChat(test.db, task.id, { chatId: "chat-1", folder: "/work" });
    await setStatus(task.id, "cancelled");
    await api().delete(`/api/tasks/${task.id}/permanently`).expect(204);
    expect(test.sqlite.prepare("select count(*) as n from agent_chats").get()).toEqual({ n: 0 });
  });

  it("leaves a line in the parent's history when it's a subtask", async () => {
    const parent = await createTask({ title: "Launch" });
    const subtask = await createTask({ title: "Typo", parentId: parent.id });
    await setStatus(subtask.id, "cancelled");
    await api().delete(`/api/tasks/${subtask.id}/permanently`).expect(204);

    const detail = (await api().get(`/api/tasks/${parent.id}`)).body;
    expect(detail.subtasks).toEqual([]);
    expect(detail.subtaskProgress).toEqual({ done: 0, cancelled: 0, total: 0 });
    expect(detail.events.at(-1)).toMatchObject({ type: "subtask_deleted", fromValue: "Typo" });
  });
});

describe("reordering tasks", () => {
  const titles = async (query = "") =>
    (await api().get(`/api/tasks${query}`).expect(200)).body.items.map(
      (task: { title: string }) => task.title,
    );
  const order = (ids: number[], after?: number | null) =>
    api().post("/api/tasks/order").send({ ids, after });

  it("puts tasks with the same priority and due date in the order given", async () => {
    const a = await createTask({ title: "A" });
    const b = await createTask({ title: "B" });
    const c = await createTask({ title: "C" });
    expect(await titles()).toEqual(["C", "B", "A"]); // newest first until something is dragged

    await order([a.id, c.id, b.id]).expect(204);
    expect(await titles()).toEqual(["A", "C", "B"]);
  });

  it("never puts a task above a more urgent one or one due sooner", async () => {
    const high = await createTask({ title: "High", priority: "high" });
    const soon = await createTask({ title: "Soon", dueDate: addDays(localDate(), 1) });
    const later = await createTask({ title: "Later", dueDate: addDays(localDate(), 5) });
    const low = await createTask({ title: "Low" });

    await order([low.id, later.id, soon.id, high.id]).expect(204);
    expect(await titles()).toEqual(["High", "Soon", "Later", "Low"]);
  });

  it("leaves the tasks that weren't sent where they were", async () => {
    const a = await createTask({ title: "A" });
    const b = await createTask({ title: "B" });
    const c = await createTask({ title: "C" });
    const d = await createTask({ title: "D" });
    expect(await titles()).toEqual(["D", "C", "B", "A"]);

    // As a list showing only A and C would: they swap, B and D stay put.
    await order([a.id, c.id]).expect(204);
    expect(await titles()).toEqual(["D", "A", "B", "C"]);
    await order([b.id, d.id]).expect(204);
    expect(await titles()).toEqual(["B", "A", "D", "C"]);
  });

  it("leaves the tasks' updated time alone, even when it numbers them all", async () => {
    const a = await createTask({ title: "A" });
    const b = await createTask({ title: "B" });
    const c = await createTask({ title: "C" });
    const updated = async () =>
      (await api().get("/api/tasks").expect(200)).body.items.map(
        (task: { id: number; updatedAt: string }) => [task.id, task.updatedAt],
      );
    const before = new Map(await updated());

    await new Promise((resolve) => setTimeout(resolve, 5));
    // The first drag numbers all top-level tasks; the second only swaps two.
    await order([a.id, c.id]).expect(204);
    await order([b.id, a.id]).expect(204);
    expect(new Map(await updated())).toEqual(before);
  });

  it("puts a new task at the top of its place", async () => {
    const a = await createTask({ title: "A" });
    const b = await createTask({ title: "B" });
    await order([a.id, b.id]).expect(204);
    await createTask({ title: "New" });
    expect(await titles()).toEqual(["New", "A", "B"]);
  });

  it("reorders a task's subtasks among themselves, without moving other tasks", async () => {
    const parent = await createTask({ title: "Parent" });
    const subtaskTitles = async () =>
      (await api().get(`/api/tasks/${parent.id}`).expect(200)).body.subtasks.map(
        (task: { title: string }) => task.title,
      );
    const first = await createTask({ title: "First", parentId: parent.id });
    const second = await createTask({ title: "Second", parentId: parent.id });
    const third = await createTask({ title: "Third", parentId: parent.id });
    const other = await createTask({ title: "Other" });
    expect(await subtaskTitles()).toEqual(["First", "Second", "Third"]);

    await order([third.id, first.id]).expect(204);
    expect(await subtaskTitles()).toEqual(["Third", "Second", "First"]);
    await order([second.id, third.id, first.id]).expect(204);
    expect(await subtaskTitles()).toEqual(["Second", "Third", "First"]);
    // The same order under the parent in a list.
    const listed = (await api().get(`/api/tasks?parentId=${parent.id}&sort=position`).expect(200))
      .body.items;
    expect(listed.map((task: { title: string }) => task.title)).toEqual([
      "Second",
      "Third",
      "First",
    ]);

    // A new subtask, and one moved here from another task, go last.
    await createTask({ title: "New", parentId: parent.id });
    await api().patch(`/api/tasks/${other.id}`).send({ parentId: parent.id }).expect(200);
    expect(await subtaskTitles()).toEqual(["Second", "Third", "First", "New", "Other"]);
    expect(await titles()).toEqual(["Parent"]);
  });

  it("puts tasks right after another one, and keeps the others in their order", async () => {
    // Added last step first, so they're listed as 1, 2, 3: a new task goes to the top.
    const steps: Record<string, number> = {};
    for (const title of ["3", "2", "1"]) steps[title] = (await createTask({ title })).id;
    expect(await titles()).toEqual(["1", "2", "3"]);

    // Two new steps in the middle, while every task still shares its position with the others.
    const b = await createTask({ title: "1b" });
    const a = await createTask({ title: "1a" });
    await order([a.id, b.id], steps["1"]).expect(204);
    expect(await titles()).toEqual(["1", "1a", "1b", "2", "3"]);

    // One that's below moves up, one that's above moves down, and one can go last.
    await order([steps["3"]!], steps["1"]).expect(204);
    expect(await titles()).toEqual(["1", "3", "1a", "1b", "2"]);
    await order([steps["1"]!, a.id], b.id).expect(204);
    expect(await titles()).toEqual(["3", "1b", "1", "1a", "2"]);
    await order([steps["3"]!], steps["2"]).expect(204);
    expect(await titles()).toEqual(["1b", "1", "1a", "2", "3"]);

    // null is the same as leaving it out: they share out the places they have.
    await order([steps["3"]!, b.id], null).expect(204);
    expect(await titles()).toEqual(["3", "1", "1a", "2", "1b"]);
  });

  it("puts subtasks after another one without moving any other task's", async () => {
    const parent = await createTask({ title: "Parent" });
    const another = await createTask({ title: "Another" });
    const subtasks: Record<string, number> = {};
    for (const title of ["A", "B", "C"]) {
      subtasks[title] = (await createTask({ title, parentId: parent.id })).id;
      await createTask({ title: `Other ${title}`, parentId: another.id });
    }
    const listOf = (id: number) => titles(`?parentId=${id}&sort=position`);
    await order([subtasks["C"]!], subtasks["A"]).expect(204);
    expect(await listOf(parent.id)).toEqual(["A", "C", "B"]);
    expect(await listOf(another.id)).toEqual(["Other A", "Other B", "Other C"]);
  });

  it("refuses tasks that aren't siblings", async () => {
    const parent = await createTask({ title: "Parent" });
    const another = await createTask({ title: "Another" });
    const sub = await createTask({ title: "Sub", parentId: parent.id });
    const otherSub = await createTask({ title: "Other sub", parentId: another.id });

    const mixed = await order([sub.id, another.id]).expect(400);
    expect(mixed.body.error.code).toBe("different_parents");
    const cousins = await order([sub.id, otherSub.id]).expect(400);
    expect(cousins.body.error.code).toBe("different_parents");
    const afterCousin = await order([sub.id], otherSub.id).expect(400);
    expect(afterCousin.body.error.code).toBe("different_parents");
  });

  it("refuses unknown and repeated tasks, and isn't recorded in the history", async () => {
    const a = await createTask({ title: "A" });
    await order([a.id, 999]).expect(404);
    await order([a.id, a.id]).expect(400);
    await order([a.id], 999).expect(404);
    expect((await order([a.id], a.id).expect(400)).body.error.code).toBe("after_itself");

    const b = await createTask({ title: "B" });
    await order([a.id, b.id]).expect(204);
    const events = (await api().get(`/api/tasks/${a.id}`).expect(200)).body.events;
    expect(events.map((event: { type: string }) => event.type)).toEqual(["created"]);
  });
});
