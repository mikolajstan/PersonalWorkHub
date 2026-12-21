import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addDays, localDate } from "../src/lib/time";
import { createTestApp } from "./helpers";

let test: ReturnType<typeof createTestApp>;
beforeEach(() => {
  test = createTestApp();
});
afterEach(() => test.sqlite.close());

const api = () => request(test.app);
const today = () => localDate();
const yesterday = () => addDays(localDate(), -1);

async function createTask(body: Record<string, unknown> = { title: "Audit the shop" }) {
  const res = await api().post("/api/tasks").send(body);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body;
}

const setMyDay = (id: number, myDay: boolean) =>
  api().patch(`/api/tasks/${id}`).send({ myDay }).expect(200);
const myDay = async () => (await api().get("/api/my-day").expect(200)).body;
const titles = async () => (await myDay()).items.map((task: { title: string }) => task.title);
const rows = () =>
  test.sqlite
    .prepare(
      "SELECT task_id AS taskId, added_on AS addedOn, removed_on AS removedOn FROM my_day_entries ORDER BY id",
    )
    .all() as { taskId: number; addedOn: string; removedOn: string | null }[];

/** Pretends the task was put on My day on an earlier day. */
const putOnMyDayEarlier = (taskId: number, day: string) =>
  test.sqlite.prepare("UPDATE my_day_entries SET added_on = ? WHERE task_id = ?").run(day, taskId);

/** Pretends the task was finished yesterday, at noon. */
const finishedEarlier = (taskId: number) =>
  test.sqlite
    .prepare("UPDATE tasks SET ended_at = ? WHERE id = ?")
    .run(new Date(`${yesterday()}T12:00:00`).toISOString(), taskId);

describe("My day", () => {
  it("starts empty", async () => {
    await createTask();
    expect(await myDay()).toEqual({ today: today(), items: [] });
  });

  it("holds the tasks put there, the newest at the bottom, and shows it on the task", async () => {
    const first = await createTask({ title: "First" });
    const second = await createTask({ title: "Second" });
    await createTask({ title: "Not planned" });

    await setMyDay(second.id, true);
    await setMyDay(first.id, true);
    // Putting a task there twice changes nothing.
    await setMyDay(second.id, true);

    expect(await titles()).toEqual(["Second", "First"]);
    const planned = (await myDay()).items[0];
    expect(planned.myDaySince).toBe(today());
    expect((await api().get(`/api/tasks/${first.id}`).expect(200)).body.myDaySince).toBe(today());

    const list = (await api().get("/api/tasks").expect(200)).body.items;
    const since = Object.fromEntries(
      list.map((t: { title: string; myDaySince: string | null }) => [t.title, t.myDaySince]),
    );
    expect(since).toEqual({ First: today(), Second: today(), "Not planned": null });
  });

  it("puts a task there when it is created, and takes it off again", async () => {
    const task = await createTask({ title: "Plan it", myDay: true });
    expect(task.myDaySince).toBe(today());
    expect(await titles()).toEqual(["Plan it"]);

    const off = await setMyDay(task.id, false);
    expect(off.body.myDaySince).toBeNull();
    expect(await titles()).toEqual([]);
    // Taken off the day it was put there, it was never planned for a whole day.
    expect(rows()).toEqual([]);
  });

  it("can't hold a done or cancelled task", async () => {
    const done = await createTask({ title: "Done one" });
    await api().patch(`/api/tasks/${done.id}`).send({ status: "done" }).expect(200);

    const refused = await api().patch(`/api/tasks/${done.id}`).send({ myDay: true }).expect(400);
    expect(refused.body.error.code).toBe("task_closed");
    const created = await api()
      .post("/api/tasks")
      .send({ title: "Already done", status: "cancelled", myDay: true })
      .expect(400);
    expect(created.body.error.code).toBe("task_closed");
    // Nothing was saved with the refused request.
    expect((await api().get("/api/tasks?view=all").expect(200)).body.items).toHaveLength(1);
  });

  it("has an order of its own, separate from the Tasks page", async () => {
    const a = await createTask({ title: "A", priority: "low" });
    const b = await createTask({ title: "B", priority: "high" });
    const c = await createTask({ title: "C" });
    for (const task of [a, b, c]) await setMyDay(task.id, true);
    expect(await titles()).toEqual(["A", "B", "C"]);

    await api()
      .post("/api/my-day/order")
      .send({ ids: [c.id, a.id, b.id] })
      .expect(204);
    expect(await titles()).toEqual(["C", "A", "B"]);
    // The Tasks page still lists them by priority.
    const list = (await api().get("/api/tasks").expect(200)).body.items;
    expect(list.map((task: { title: string }) => task.title)).toEqual(["B", "A", "C"]);
  });

  it("orders the tasks sent among themselves and leaves the others where they are", async () => {
    const tasks = [];
    for (const title of ["A", "B", "C", "D"]) {
      const task = await createTask({ title });
      await setMyDay(task.id, true);
      tasks.push(task);
    }
    // B and D swap places; A and C stay.
    await api()
      .post("/api/my-day/order")
      .send({ ids: [tasks[3].id, tasks[1].id] })
      .expect(204);
    expect(await titles()).toEqual(["A", "D", "C", "B"]);
  });

  it("refuses to order a task that isn't on My day", async () => {
    const planned = await createTask({ title: "Planned" });
    const other = await createTask({ title: "Other" });
    await setMyDay(planned.id, true);

    const res = await api()
      .post("/api/my-day/order")
      .send({ ids: [planned.id, other.id] })
      .expect(400);
    expect(res.body.error.code).toBe("not_on_my_day");
  });

  it("keeps an unfinished task on My day the next day, and says since when", async () => {
    const task = await createTask({ title: "Left over" });
    await setMyDay(task.id, true);
    putOnMyDayEarlier(task.id, yesterday());

    const { items } = await myDay();
    expect(items.map((t: { title: string }) => t.title)).toEqual(["Left over"]);
    expect(items[0].myDaySince).toBe(yesterday());
  });

  it("keeps a task finished today for the rest of the day, and drops it from the next day", async () => {
    const task = await createTask({ title: "Finished" });
    await createTask({ title: "Still open" });
    await setMyDay(task.id, true);
    await api().patch(`/api/tasks/${task.id}`).send({ status: "done" }).expect(200);

    expect(await titles()).toEqual(["Finished"]);

    // The next day: it was finished yesterday.
    putOnMyDayEarlier(task.id, yesterday());
    finishedEarlier(task.id);
    expect(await titles()).toEqual([]);
    // Its days were kept for the review: planned until the day it was finished, then over.
    const [entry] = rows();
    expect(entry!.addedOn).toBe(yesterday());
    expect(entry!.removedOn).toBe(today());
  });

  it("doesn't bring back a task finished on an earlier day when it is opened again", async () => {
    const task = await createTask({ title: "Old" });
    await setMyDay(task.id, true);
    putOnMyDayEarlier(task.id, addDays(today(), -3));
    await api().patch(`/api/tasks/${task.id}`).send({ status: "done" }).expect(200);
    finishedEarlier(task.id);

    // Opened again before My day was read since: it doesn't come back by itself.
    await api().patch(`/api/tasks/${task.id}`).send({ status: "todo" }).expect(200);
    expect(await titles()).toEqual([]);
    expect((await api().get(`/api/tasks/${task.id}`).expect(200)).body.myDaySince).toBeNull();

    // But it can be planned again, which starts a new row.
    await setMyDay(task.id, true);
    expect(await titles()).toEqual(["Old"]);
    expect(rows()).toHaveLength(2);
  });

  it("keeps a task opened again the same day it was finished", async () => {
    const task = await createTask({ title: "Oops" });
    await setMyDay(task.id, true);
    await api().patch(`/api/tasks/${task.id}`).send({ status: "done" }).expect(200);
    await api().patch(`/api/tasks/${task.id}`).send({ status: "in_progress" }).expect(200);

    expect(await titles()).toEqual(["Oops"]);
  });

  it("records the days a task was planned when it is taken off later", async () => {
    const task = await createTask({ title: "Dropped" });
    await setMyDay(task.id, true);
    putOnMyDayEarlier(task.id, yesterday());

    await setMyDay(task.id, false);
    expect(rows()).toEqual([{ taskId: task.id, addedOn: yesterday(), removedOn: today() }]);
    expect(await titles()).toEqual([]);
  });

  it("can reopen and plan a task in one request", async () => {
    const task = await createTask({ title: "Again" });
    await api().patch(`/api/tasks/${task.id}`).send({ status: "done" }).expect(200);

    const res = await api()
      .patch(`/api/tasks/${task.id}`)
      .send({ status: "todo", myDay: true })
      .expect(200);
    expect(res.body.myDaySince).toBe(today());
  });

  it("goes with the task when it is deleted for good", async () => {
    const task = await createTask({ title: "Gone" });
    await setMyDay(task.id, true);
    await api().patch(`/api/tasks/${task.id}`).send({ status: "cancelled" }).expect(200);
    await api().delete(`/api/tasks/${task.id}/permanently`).expect(204);

    expect(rows()).toEqual([]);
  });

  it("is described in the API", async () => {
    const spec = (await api().get("/api/openapi.json").expect(200)).body;
    expect(Object.keys(spec.paths)).toEqual(expect.arrayContaining(["/my-day", "/my-day/order"]));
  });
});
