import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestApp } from "./helpers";

let test: ReturnType<typeof createTestApp>;
beforeEach(() => {
  test = createTestApp();
});
afterEach(() => test.sqlite.close());

const api = () => request(test.app);

async function createTask(body: Record<string, unknown> = { title: "Audit the shop" }) {
  const res = await api().post("/api/tasks").send(body);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body;
}

const getTask = async (id: number) => (await api().get(`/api/tasks/${id}`).expect(200)).body;
const history = async (id: number) =>
  (await getTask(id)).events.map((event: { type: string }) => event.type);

/** A moment `minutes` minutes ago, as ISO. */
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

describe("time tracking", () => {
  it("starts and stops a task's timer, with a note", async () => {
    const task = await createTask();
    const started = await api()
      .post(`/api/tasks/${task.id}/timer`)
      .send({ note: "Part 1" })
      .expect(201);
    expect(started.body).toMatchObject({ taskId: task.id, endedAt: null, note: "Part 1" });

    let detail = await getTask(task.id);
    expect(detail.timerStartedAt).toBe(started.body.startedAt);
    expect(detail.timeEntries).toHaveLength(1);
    const listed = (await api().get("/api/tasks").expect(200)).body.items[0];
    expect(listed.timerStartedAt).toBe(started.body.startedAt);

    const stopped = await api()
      .post(`/api/tasks/${task.id}/timer/stop`)
      .send({ note: "Part 1: the task object" })
      .expect(200);
    expect(stopped.body.endedAt).not.toBeNull();
    expect(stopped.body.note).toBe("Part 1: the task object");

    detail = await getTask(task.id);
    expect(detail.timerStartedAt).toBeNull();
    expect(await history(task.id)).toEqual(["created", "timer_started", "timer_stopped"]);
  });

  it("keeps the start's note when the stop sends none, and clears it with an empty one", async () => {
    const task = await createTask();
    await api().post(`/api/tasks/${task.id}/timer`).send({ note: "Kept" }).expect(201);
    const kept = await api().post(`/api/tasks/${task.id}/timer/stop`).send({}).expect(200);
    expect(kept.body.note).toBe("Kept");

    await api().post(`/api/tasks/${task.id}/timer`).send({ note: "Gone" }).expect(201);
    const cleared = await api()
      .post(`/api/tasks/${task.id}/timer/stop`)
      .send({ note: " " })
      .expect(200);
    expect(cleared.body.note).toBeNull();
  });

  it("runs one timer per task, and stops only a running one", async () => {
    const task = await createTask();
    const other = await createTask({ title: "Another" });
    await api().post(`/api/tasks/${task.id}/timer/stop`).send({}).expect(400);
    await api().post(`/api/tasks/${task.id}/timer`).send({}).expect(201);
    const again = await api().post(`/api/tasks/${task.id}/timer`).send({}).expect(409);
    expect(again.body.error.code).toBe("timer_running");
    // Another task's timer can run at the same time.
    await api().post(`/api/tasks/${other.id}/timer`).send({}).expect(201);
    await api().post("/api/tasks/999/timer").send({}).expect(404);
  });

  it("adds time by hand, and counts it in the task's total", async () => {
    const task = await createTask();
    await api()
      .post(`/api/tasks/${task.id}/time-entries`)
      .send({ startedAt: ago(115), endedAt: ago(85), note: "Part 1" })
      .expect(201);
    const second = await api()
      .post(`/api/tasks/${task.id}/time-entries`)
      .send({
        startedAt: "2026-12-01T13:50:00+01:00",
        endedAt: "2026-12-01T14:45:00+01:00",
        note: "Part 2 and 3",
      })
      .expect(201);
    expect(second.body).toMatchObject({
      startedAt: "2026-12-01T12:50:00.000Z",
      endedAt: "2026-12-01T13:45:00.000Z",
      agent: null,
    });

    const detail = await getTask(task.id);
    expect(detail.trackedSeconds).toBe(30 * 60 + 55 * 60);
    // Newest first.
    expect(detail.timeEntries.map((entry: { note: string }) => entry.note)).toEqual([
      "Part 1",
      "Part 2 and 3",
    ]);
    expect(detail.events.at(-1)).toMatchObject({ type: "time_added", toValue: String(55 * 60) });
  });

  it("refuses time that ends before it starts, or in the future", async () => {
    const task = await createTask();
    const backwards = await api()
      .post(`/api/tasks/${task.id}/time-entries`)
      .send({ startedAt: ago(10), endedAt: ago(20) })
      .expect(400);
    expect(backwards.body.error.code).toBe("time_out_of_order");
    const future = await api()
      .post(`/api/tasks/${task.id}/time-entries`)
      .send({ startedAt: ago(10), endedAt: ago(-30) })
      .expect(400);
    expect(future.body.error.code).toBe("time_in_future");
  });

  it("corrects an entry, and stops a running timer given an end", async () => {
    const task = await createTask();
    const { body: entry } = await api()
      .post(`/api/tasks/${task.id}/time-entries`)
      .send({ startedAt: ago(60), endedAt: ago(30) })
      .expect(201);
    const edited = await api()
      .patch(`/api/time-entries/${entry.id}`)
      .send({ startedAt: ago(90), note: "Longer" })
      .expect(200);
    expect(edited.body.note).toBe("Longer");
    expect((await getTask(task.id)).trackedSeconds).toBeGreaterThanOrEqual(60 * 60 - 1);
    await api()
      .patch(`/api/time-entries/${entry.id}`)
      .send({ endedAt: ago(100) })
      .expect(400);

    const { body: running } = await api().post(`/api/tasks/${task.id}/timer`).send({});
    await api()
      .patch(`/api/time-entries/${running.id}`)
      .send({ endedAt: ago(0) })
      .expect(200);
    const detail = await getTask(task.id);
    expect(detail.timerStartedAt).toBeNull();
    expect(detail.events.map((event: { type: string }) => event.type).slice(-3)).toEqual([
      "time_edited",
      "timer_started",
      "timer_stopped",
    ]);
  });

  it("deletes an entry and brings it back", async () => {
    const task = await createTask();
    const { body: entry } = await api()
      .post(`/api/tasks/${task.id}/time-entries`)
      .send({ startedAt: ago(60), endedAt: ago(30) })
      .expect(201);
    await api().delete(`/api/time-entries/${entry.id}`).expect(200);
    let detail = await getTask(task.id);
    expect(detail.trackedSeconds).toBe(0);
    expect(detail.timeEntries).toHaveLength(0);
    await api().patch(`/api/time-entries/${entry.id}`).send({ note: "x" }).expect(400);

    const bell = (await api().get("/api/notifications").expect(200)).body.items;
    expect(bell).toContainEqual(
      expect.objectContaining({
        kind: "deleted",
        title: "Time entry of 30m was deleted",
        undoPath: `/api/time-entries/${entry.id}/restore`,
      }),
    );

    await api().post(`/api/time-entries/${entry.id}/restore`).expect(200);
    detail = await getTask(task.id);
    expect(detail.trackedSeconds).toBe(30 * 60);
    expect(await history(task.id)).toEqual([
      "created",
      "time_added",
      "time_deleted",
      "time_restored",
    ]);
  });

  it("doesn't bring back a deleted running timer while another one runs", async () => {
    const task = await createTask();
    const { body: first } = await api().post(`/api/tasks/${task.id}/timer`).send({});
    await api().delete(`/api/time-entries/${first.id}`).expect(200);
    await api().post(`/api/tasks/${task.id}/timer`).send({}).expect(201);
    const res = await api().post(`/api/time-entries/${first.id}/restore`).expect(409);
    expect(res.body.error.code).toBe("timer_running");
  });

  it("stops the timer when the task is closed", async () => {
    const task = await createTask();
    const subtask = await createTask({ title: "Part", parentId: task.id });
    await api().post(`/api/tasks/${task.id}/timer`).send({}).expect(201);
    await api().post(`/api/tasks/${subtask.id}/timer`).send({}).expect(201);
    await api()
      .patch(`/api/tasks/${task.id}`)
      .send({ status: "done", closeOpenSubtasks: true })
      .expect(200);
    expect((await getTask(task.id)).timerStartedAt).toBeNull();
    expect((await getTask(subtask.id)).timerStartedAt).toBeNull();
    expect((await history(task.id)).slice(-2)).toEqual(["status_changed", "timer_stopped"]);
  });

  it("names the agent that tracked the time", async () => {
    const task = await createTask();
    const { body } = await api()
      .post(`/api/tasks/${task.id}/timer`)
      .set("User-Agent", `claude-agent (task #${task.id})`)
      .send({})
      .expect(201);
    expect(body.agent).toBe(`claude-agent (task #${task.id})`);
    const conflict = await api().post(`/api/tasks/${task.id}/timer`).send({}).expect(409);
    expect(conflict.body.error.message).toContain(`started by claude-agent (task #${task.id})`);
  });

  it("names an agent that came through the MCP server too", async () => {
    const task = await createTask();
    const { body } = await api()
      .post(`/api/tasks/${task.id}/timer`)
      .set("User-Agent", `mcp-agent cursor (task #${task.id})`)
      .send({})
      .expect(201);
    expect(body.agent).toBe(`mcp-agent cursor (task #${task.id})`);
  });

  it("removes the entries with a task deleted permanently", async () => {
    const task = await createTask();
    await api()
      .post(`/api/tasks/${task.id}/time-entries`)
      .send({ startedAt: ago(60), endedAt: ago(30) })
      .expect(201);
    await api().patch(`/api/tasks/${task.id}`).send({ status: "cancelled" }).expect(200);
    await api().delete(`/api/tasks/${task.id}/permanently`).expect(204);
    const left = test.sqlite.prepare("select count(*) as n from time_entries").get() as {
      n: number;
    };
    expect(left.n).toBe(0);
  });
});

describe("formatDuration", () => {
  it("shows hours and minutes, and seconds when asked", async () => {
    const { formatDuration } = await import("@workhub/shared");
    expect(formatDuration(0)).toBe("0m");
    expect(formatDuration(12)).toBe("<1m");
    expect(formatDuration(45 * 60)).toBe("45m");
    expect(formatDuration(3600 + 5 * 60 + 12)).toBe("1h 5m");
    expect(formatDuration(3 * 3600)).toBe("3h");
    expect(formatDuration(3600 + 5 * 60 + 12, { seconds: true })).toBe("1h 5m 12s");
    expect(formatDuration(7, { seconds: true })).toBe("7s");
  });
});
