import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getDashboard } from "../src/services/dashboard";
import { createTestApp } from "./helpers";

let test: ReturnType<typeof createTestApp>;
beforeEach(() => {
  test = createTestApp();
});
afterEach(() => test.sqlite.close());

const api = () => request(test.app);

// A fixed "now" so the weeks don't depend on when the tests run: Wednesday 2 December 2026.
const NOW = new Date("2026-12-02T12:00:00.000Z");
const dashboard = (timeZone = "Europe/Warsaw", weeks = 4) =>
  getDashboard(test.db, { timeZone, weeks }, NOW);

async function createTask(body: Record<string, unknown>) {
  const res = await api().post("/api/tasks").send(body);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as { id: number };
}

/** Moves a task to a status, then rewrites its times, as if it happened in the past. */
async function finish(id: number, times: { startedAt?: string; endedAt: string }) {
  if (times.startedAt) await api().patch(`/api/tasks/${id}`).send({ status: "in_progress" });
  await api().patch(`/api/tasks/${id}`).send({ status: "done" });
  test.sqlite
    .prepare("UPDATE tasks SET started_at = ?, ended_at = ? WHERE id = ?")
    .run(times.startedAt ?? null, times.endedAt, id);
}

describe("dashboard", () => {
  it("lists every week and every group, even with no tasks", () => {
    const d = dashboard();
    expect(d.today).toBe("2026-12-02");
    expect(d.finishedPerWeek.map((w) => w.weekStart)).toEqual([
      "2026-11-09",
      "2026-11-16",
      "2026-11-23",
      "2026-11-30",
    ]);
    expect(d.finishedPerWeek.every((w) => w.done.length === 0)).toBe(true);
    expect(d.groups.map((g) => g.name)).toEqual(["Netivo", "My clients", "Internal", "No group"]);
    expect(d.summary).toEqual({
      open: 0,
      openSubtasks: 0,
      dueToday: 0,
      overdue: 0,
      stuck: 0,
      doneThisWeek: 0,
    });
    expect(d.durations).toMatchObject({ tracked: 0, notTracked: 0, medianSeconds: null });
  });

  it("counts a task in the week it was finished where you are", async () => {
    const task = await createTask({ title: "Late night" });
    // Sunday 23:30 in UTC is already Monday 00:30 in Warsaw.
    await finish(task.id, { endedAt: "2026-11-29T23:30:00.000Z" });

    const weekOf = (timeZone: string) =>
      dashboard(timeZone).finishedPerWeek.find((w) => w.done.length > 0)?.weekStart;
    expect(weekOf("Europe/Warsaw")).toBe("2026-11-30");
    expect(weekOf("UTC")).toBe("2026-11-23");
    expect(dashboard("Europe/Warsaw").summary.doneThisWeek).toBe(1);
    expect(dashboard("UTC").summary.doneThisWeek).toBe(0);
  });

  it("splits finished tasks and subtasks by group, leaving out cancelled tasks", async () => {
    const { body: acme } = await api().post("/api/clients").send({ name: "Acme", groupId: 1 });
    const { body: mine } = await api().post("/api/clients").send({ name: "Mine", groupId: 2 });
    const a = await createTask({ title: "A", clientId: acme.id });
    const b = await createTask({ title: "B", clientId: mine.id });
    const c = await createTask({ title: "C" });
    const sub = await createTask({ title: "Sub", parentId: a.id });
    const dropped = await createTask({ title: "Dropped", clientId: acme.id });
    for (const task of [a, b, c, sub]) await finish(task.id, { endedAt: "2026-12-01T10:00:00Z" });
    await api().patch(`/api/tasks/${dropped.id}`).send({ status: "cancelled" });

    // The subtask takes its parent's client, Acme, so it counts for Acme's group.
    const thisWeek = dashboard().finishedPerWeek.at(-1)!;
    expect(thisWeek.done).toEqual([
      { groupId: 1, count: 2 },
      { groupId: 2, count: 1 },
      { groupId: null, count: 1 },
    ]);
    expect(dashboard().summary.doneThisWeek).toBe(4);

    // A deleted group's clients count as having no group, as on the Clients page.
    await api().delete("/api/groups/2").expect(200);
    expect(dashboard().finishedPerWeek.at(-1)!.done).toEqual([
      { groupId: 1, count: 2 },
      { groupId: null, count: 2 },
    ]);
  });

  it("measures the time tracked on finished tasks, not the days from start to Done", async () => {
    /** Adds time by hand to a task, in entries of these many minutes, on 1 December. */
    const track = async (id: number, ...minutes: number[]) => {
      for (const [i, length] of minutes.entries()) {
        const startedAt = new Date(Date.UTC(2026, 11, 1, 8 + i * 2));
        const endedAt = new Date(startedAt.getTime() + length * 60_000);
        await api()
          .post(`/api/tasks/${id}/time-entries`)
          .send({ startedAt: startedAt.toISOString(), endedAt: endedAt.toISOString() })
          .expect(201);
      }
    };
    // Weeks between start and Done, yet only 10 minutes of work: the minutes count.
    const quick = await createTask({ title: "Quick" });
    await track(quick.id, 10);
    await finish(quick.id, { startedAt: "2026-11-10T09:00:00Z", endedAt: "2026-12-01T18:00:00Z" });
    // Two entries add up: 50 + 40 minutes.
    const parent = await createTask({ title: "Parent" });
    await track(parent.id, 50, 40);
    await finish(parent.id, { endedAt: "2026-12-01T18:00:00Z" });
    // A subtask's time is its own, and doesn't count for its parent again.
    const sub = await createTask({ title: "Sub", parentId: parent.id });
    await track(sub.id, 100);
    await finish(sub.id, { endedAt: "2026-12-01T18:00:00Z" });
    const long = await createTask({ title: "Long" });
    await track(long.id, 110, 110, 110, 110, 110);
    await finish(long.id, { endedAt: "2026-12-01T18:00:00Z" });
    // Finished without any time tracked: left out, but counted apart.
    const untracked = await createTask({ title: "Untracked" });
    await finish(untracked.id, {
      startedAt: "2026-11-30T09:00:00Z",
      endedAt: "2026-12-01T12:00:00Z",
    });
    // Time deleted doesn't count, and an open task's time doesn't either.
    const deleted = await createTask({ title: "Deleted time" });
    await track(deleted.id, 30);
    const [entry] = (await api().get(`/api/tasks/${deleted.id}`).expect(200)).body.timeEntries;
    await api().delete(`/api/time-entries/${entry.id}`).expect(200);
    await finish(deleted.id, { endedAt: "2026-12-01T18:00:00Z" });
    await track((await createTask({ title: "Still open" })).id, 45);

    const { durations: d } = dashboard();
    expect(d.tracked).toBe(4);
    expect(d.notTracked).toBe(2);
    expect(d.medianSeconds).toBe(95 * 60); // halfway between 90 and 100 minutes
    expect(d.buckets.map((b) => b.count)).toEqual([1, 0, 0, 2, 0, 0, 1]);
  });

  it("counts open tasks and subtasks per client, most first", async () => {
    const { body: acme } = await api().post("/api/clients").send({ name: "Acme", groupId: 1 });
    const { body: beta } = await api().post("/api/clients").send({ name: "Beta" });
    await createTask({ title: "A1", clientId: acme.id });
    const a2 = await createTask({ title: "A2", clientId: acme.id });
    await createTask({ title: "A2 sub", parentId: a2.id });
    await createTask({ title: "B1", clientId: beta.id });
    await createTask({ title: "Done", clientId: beta.id, status: "done" });

    expect(dashboard().openPerClient.map((c) => [c.name, c.count, c.color])).toEqual([
      ["Acme", 3, "blue"],
      ["Beta", 1, "gray"],
    ]);
    expect(dashboard().summary).toMatchObject({ open: 4, openSubtasks: 1 });
  });

  it("counts subtasks in every number, like the Today and Stuck views", async () => {
    const parent = await createTask({ title: "Parent", dueDate: "2026-12-02" });
    const sub = await createTask({
      title: "Overdue sub",
      parentId: parent.id,
      dueDate: "2026-12-01",
    });
    const stuckSub = await createTask({ title: "Stuck sub", parentId: parent.id });
    await api().patch(`/api/tasks/${stuckSub.id}`).send({ status: "in_progress" });
    test.sqlite
      .prepare("UPDATE tasks SET status_changed_at = ? WHERE id = ?")
      .run("2026-11-01T10:00:00.000Z", stuckSub.id);
    const doneSub = await createTask({ title: "Done sub", parentId: parent.id });
    await finish(doneSub.id, { endedAt: "2026-12-01T10:00:00Z" });

    const { summary } = dashboard();
    expect(summary).toMatchObject({
      open: 3,
      openSubtasks: 2,
      dueToday: 2,
      overdue: 1,
      stuck: 1,
      doneThisWeek: 1,
    });
    expect(sub.id).toBeGreaterThan(parent.id);
  });

  it("is served at /api/dashboard and checks the time zone", async () => {
    const res = await api().get("/api/dashboard?timeZone=Europe/Warsaw&weeks=6").expect(200);
    expect(res.body.finishedPerWeek).toHaveLength(6);
    expect(res.body.timeZone).toBe("Europe/Warsaw");

    const bad = await api().get("/api/dashboard?timeZone=Mars/Olympus").expect(400);
    expect(bad.body.error.code).toBe("validation_failed");
  });
});
