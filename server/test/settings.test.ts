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
    expect(res.body.logRetentionDays).toBe(14);
  });

  it("store how many days of log files to keep", async () => {
    await api().patch("/api/settings").send({ logRetentionDays: 30 }).expect(200);
    expect((await api().get("/api/settings")).body.logRetentionDays).toBe(30);
    for (const logRetentionDays of [0, 366, 1.5]) {
      await api().patch("/api/settings").send({ logRetentionDays }).expect(400);
    }
    expect(() => test.sqlite.prepare("UPDATE settings SET log_retention_days = 0").run()).toThrow(
      /CHECK constraint failed/,
    );
  });

  it("store how many days of backups to keep", async () => {
    expect((await api().get("/api/settings")).body.backupRetentionDays).toBe(14);
    await api().patch("/api/settings").send({ backupRetentionDays: 30 }).expect(200);
    expect((await api().get("/api/settings")).body.backupRetentionDays).toBe(30);
    for (const backupRetentionDays of [0, 366, 1.5]) {
      await api().patch("/api/settings").send({ backupRetentionDays }).expect(400);
    }
    expect(() =>
      test.sqlite.prepare("UPDATE settings SET backup_retention_days = 0").run(),
    ).toThrow(/CHECK constraint failed/);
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

  it("start with the built-in agent guidelines, and keep yours until you go back", async () => {
    const start = (await api().get("/api/settings").expect(200)).body;
    expect(start.agentGuidelinesDefault).toBe(true);
    expect(start.agentGuidelines).toContain("## What comes first");
    expect(start.agentGuidelines).toContain("git fetch origin");

    const mine = "# My rules\n\n- Ask first.";
    const changed = await api()
      .patch("/api/settings")
      .send({ agentGuidelines: `  ${mine}\n\n` })
      .expect(200);
    expect(changed.body).toMatchObject({ agentGuidelines: mine, agentGuidelinesDefault: false });
    await api().patch("/api/settings").send({ stuckAfterDays: 9 }).expect(200);
    expect((await api().get("/api/settings")).body.agentGuidelines).toBe(mine);

    // null, an empty text, or the built-in text itself: the built-in text again.
    for (const agentGuidelines of [null, "   ", start.agentGuidelines]) {
      await api().patch("/api/settings").send({ agentGuidelines: mine }).expect(200);
      const back = await api().patch("/api/settings").send({ agentGuidelines }).expect(200);
      expect(back.body).toMatchObject({
        agentGuidelines: start.agentGuidelines,
        agentGuidelinesDefault: true,
      });
    }
  });

  describe.each([
    { setting: "reviewSummaryPrompt", says: "Always name a task by its title", max: 10_000 },
    { setting: "projectSetupPrompt", says: "Don't assume anything", max: 20_000 },
  ])("$setting", ({ setting, says, max }) => {
    const isDefault = `${setting}Default`;
    const change = (text: string | null) =>
      api()
        .patch("/api/settings")
        .send({ [setting]: text });

    it("is the built-in text until you change it, and again when you go back", async () => {
      const start = (await api().get("/api/settings").expect(200)).body;
      expect(start[isDefault]).toBe(true);
      expect(start[setting]).toContain(says);

      const mine = "Write three lines per client.";
      const changed = await change(`  ${mine}\n\n`).expect(200);
      expect(changed.body).toMatchObject({ [setting]: mine, [isDefault]: false });
      // Another setting changes, the text stays; the agent guidelines are a separate setting.
      const other = await api().patch("/api/settings").send({ stuckAfterDays: 9 }).expect(200);
      expect(other.body).toMatchObject({ [setting]: mine, agentGuidelinesDefault: true });

      // null, an empty text, or the built-in text itself: the built-in text again.
      for (const text of [null, "   ", start[setting]]) {
        await change(mine).expect(200);
        const back = await change(text).expect(200);
        expect(back.body).toMatchObject({ [setting]: start[setting], [isDefault]: true });
      }
    });

    it("is refused when it's too long", async () => {
      const res = await change("x".repeat(max + 1)).expect(400);
      expect(res.body.error.code).toBe("validation_failed");
    });
  });

  it("count guidelines saved before the built-in text caught up with them as the built-in text", async () => {
    // As when a change is saved in Settings, then the same text ships as the app's own.
    const builtIn = (await api().get("/api/settings")).body.agentGuidelines as string;
    test.sqlite.prepare("update settings set agent_guidelines = ?").run(`${builtIn.trim()}\n`);
    const res = (await api().get("/api/settings").expect(200)).body;
    expect(res).toMatchObject({ agentGuidelines: builtIn, agentGuidelinesDefault: true });
  });

  it("refuse agent guidelines that are too long", async () => {
    const agentGuidelines = "x".repeat(50_001);
    await api().patch("/api/settings").send({ agentGuidelines }).expect(400);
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

describe("the MCP server's switch", () => {
  it("is on until switched off", async () => {
    expect((await api().get("/api/settings").expect(200)).body.mcpEnabled).toBe(true);
    await api().patch("/api/settings").send({ mcpEnabled: false }).expect(200);
    expect((await api().get("/api/settings")).body.mcpEnabled).toBe(false);
    await api().patch("/api/settings").send({ mcpEnabled: "no" }).expect(400);
  });
});
