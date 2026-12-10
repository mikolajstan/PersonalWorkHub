import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestApp } from "./helpers";

let test: ReturnType<typeof createTestApp>;
beforeEach(() => {
  test = createTestApp();
});
afterEach(() => test.sqlite.close());

const api = () => request(test.app);

describe("settings", () => {
  it("start with a task counting as stuck after 14 days", async () => {
    const res = await api().get("/api/settings").expect(200);
    expect(res.body.stuckAfterDays).toBe(14);
    expect(res.body.logLevel).toBe("info");
  });

  it("change only what is sent", async () => {
    const res = await api().patch("/api/settings").send({ stuckAfterDays: 7 }).expect(200);
    expect(res.body.stuckAfterDays).toBe(7);
    await api().patch("/api/settings").send({}).expect(200);
    expect((await api().get("/api/settings")).body.stuckAfterDays).toBe(7);
  });

  it("refuse a number of days out of range", async () => {
    for (const stuckAfterDays of [0, 366, 2.5]) {
      const res = await api().patch("/api/settings").send({ stuckAfterDays }).expect(400);
      expect(res.body.error.code).toBe("validation_failed");
    }
  });

  it("are checked by the database too", () => {
    expect(() => test.sqlite.prepare("UPDATE settings SET stuck_after_days = 0").run()).toThrow(
      /CHECK constraint failed/,
    );
    expect(() => test.sqlite.prepare("INSERT INTO settings (id) VALUES (2)").run()).toThrow(
      /CHECK constraint failed/,
    );
  });
});
