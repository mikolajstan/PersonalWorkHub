import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import { loadConfig } from "../src/config";
import { openDatabase } from "../src/db";
import {
  backupName,
  createBackup,
  hasPendingMigrations,
  isBackupName,
  listBackups,
  pruneBackups,
  startDailyBackups,
} from "../src/services/backups";
import { createTestApp } from "./helpers";

const MIGRATIONS_DIR = path.resolve(import.meta.dirname, "../drizzle");

let dir: string;
const cleanups: (() => void)[] = [];
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "workhub-backups-"));
  // Keep the terminal quiet.
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup());
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

/** A real database file in the temp folder, with one task in it. */
function openFileDatabase(name = "workhub.sqlite") {
  const file = path.join(dir, "data", name);
  const opened = openDatabase(file);
  cleanups.push(() => opened.sqlite.close());
  opened.sqlite.exec("INSERT INTO clients (name, group_id) VALUES ('Acme', 1)");
  const target = { dir: path.join(dir, "backups"), databaseFile: file };
  return { ...opened, file, target };
}

describe("backup names", () => {
  const live = "/x/data/workhub.sqlite";
  const dev = "/x/data/workhub-dev.sqlite";

  it("are the database's name and the local time", () => {
    const moment = new Date(2026, 11, 20, 21, 30, 15);
    expect(backupName(live, moment)).toBe("workhub-2026-12-20-213015.sqlite");
    expect(backupName(dev, moment)).toBe("workhub-dev-2026-12-20-213015.sqlite");
    expect(backupName(live, moment, true)).toBe("workhub-2026-12-20-213015-before-update.sqlite");
  });

  it("only match this database's copies: workhub never picks up workhub-dev", () => {
    expect(isBackupName(live, "workhub-2026-12-20-213015.sqlite")).toBe(true);
    expect(isBackupName(live, "workhub-2026-12-20-213015-before-update.sqlite")).toBe(true);
    expect(isBackupName(live, "workhub-dev-2026-12-20-213015.sqlite")).toBe(false);
    expect(isBackupName(dev, "workhub-dev-2026-12-20-213015.sqlite")).toBe(true);
    expect(isBackupName(dev, "workhub-2026-12-20-213015.sqlite")).toBe(false);
    for (const other of [
      "workhub-2026-12-20-213015.sqlite.tmp",
      ".workhub-2026-12-20-213015.sqlite.tmp",
      "workhub-2026-12-20.sqlite",
      "my-workhub-2026-12-20-213015.sqlite",
      "notes.txt",
    ]) {
      expect(isBackupName(live, other)).toBe(false);
    }
  });

  it("treat dots in the database's name as dots", () => {
    expect(isBackupName("/x/a.b.sqlite", "a.b-2026-12-20-213015.sqlite")).toBe(true);
    expect(isBackupName("/x/a.b.sqlite", "axb-2026-12-20-213015.sqlite")).toBe(false);
  });
});

describe("a backup", () => {
  it("is a database with the data in it, and is listed", () => {
    const { sqlite, target } = openFileDatabase();
    const backup = createBackup(sqlite, target, { now: new Date(2026, 11, 20, 9, 12, 0) });
    expect(backup.name).toBe("workhub-2026-12-20-091200.sqlite");
    expect(backup.size).toBeGreaterThan(0);
    expect(new Date(backup.createdAt)).toEqual(new Date(2026, 11, 20, 9, 12, 0));

    const copy = new Database(path.join(target.dir, backup.name), { readonly: true });
    expect(copy.prepare("SELECT name FROM clients WHERE name = 'Acme'").all()).toHaveLength(1);
    copy.close();
    // Nothing is left over from writing it.
    expect(readdirSync(target.dir)).toEqual([backup.name]);
    expect(listBackups(target)).toEqual([backup]);
  });

  it("never overwrites another: two in one second get the next free second", () => {
    const { sqlite, target } = openFileDatabase();
    const now = new Date(2026, 11, 20, 9, 12, 0);
    const first = createBackup(sqlite, target, { now });
    const second = createBackup(sqlite, target, { now });
    expect(second.name).toBe("workhub-2026-12-20-091201.sqlite");
    expect(listBackups(target).map((backup) => backup.name)).toEqual([second.name, first.name]);
  });

  it("is listed newest first, only for its own database", () => {
    const { sqlite, target } = openFileDatabase();
    createBackup(sqlite, target, { now: new Date(2026, 11, 18, 8, 0, 0) });
    createBackup(sqlite, target, { now: new Date(2026, 11, 20, 8, 0, 0), beforeUpdate: true });
    createBackup(sqlite, target, { now: new Date(2026, 11, 19, 8, 0, 0) });
    writeFileSync(path.join(target.dir, "workhub-dev-2026-12-21-080000.sqlite"), "dev");
    expect(listBackups(target).map((backup) => backup.name)).toEqual([
      "workhub-2026-12-20-080000-before-update.sqlite",
      "workhub-2026-12-19-080000.sqlite",
      "workhub-2026-12-18-080000.sqlite",
    ]);
  });

  it("lists nothing when the folder doesn't exist yet", () => {
    expect(listBackups({ dir: path.join(dir, "none"), databaseFile: "workhub.sqlite" })).toEqual(
      [],
    );
  });
});

describe("pruning backups", () => {
  const now = new Date(2026, 11, 20, 12, 0, 0);

  it("deletes the copies older than the days kept, and only this database's", () => {
    const { sqlite, target } = openFileDatabase();
    for (const day of [20, 10, 5, 1]) {
      createBackup(sqlite, target, { now: new Date(2026, 11, day, 8, 0, 0) });
    }
    mkdirSync(target.dir, { recursive: true });
    writeFileSync(path.join(target.dir, "workhub-dev-2026-01-01-080000.sqlite"), "dev");
    writeFileSync(path.join(target.dir, "notes.txt"), "mine");

    const deleted = pruneBackups(target, 14, now);
    expect(deleted).toEqual([
      "workhub-2026-12-05-080000.sqlite",
      "workhub-2026-12-01-080000.sqlite",
    ]);
    expect(readdirSync(target.dir).sort()).toEqual([
      "notes.txt",
      "workhub-2026-12-10-080000.sqlite",
      "workhub-2026-12-20-080000.sqlite",
      "workhub-dev-2026-01-01-080000.sqlite",
    ]);
  });

  it("always keeps the newest, however old", () => {
    const { sqlite, target } = openFileDatabase();
    createBackup(sqlite, target, { now: new Date(2026, 0, 1, 8, 0, 0) });
    createBackup(sqlite, target, { now: new Date(2026, 0, 2, 8, 0, 0) });
    expect(pruneBackups(target, 1, now)).toEqual(["workhub-2026-01-01-080000.sqlite"]);
    expect(listBackups(target)).toHaveLength(1);
    expect(pruneBackups(target, 1, now)).toEqual([]);
  });

  it("does nothing without a folder", () => {
    expect(
      pruneBackups({ dir: path.join(dir, "none"), databaseFile: "workhub.sqlite" }, 1),
    ).toEqual([]);
  });
});

describe("pending migrations", () => {
  it("are none in a new, empty file", () => {
    const sqlite = new Database(path.join(dir, "empty.sqlite"));
    cleanups.push(() => sqlite.close());
    expect(hasPendingMigrations(sqlite, MIGRATIONS_DIR)).toBe(false);
  });

  it("are none in a file that is up to date", () => {
    const { sqlite } = openFileDatabase();
    expect(hasPendingMigrations(sqlite, MIGRATIONS_DIR)).toBe(false);
  });

  it("are found in a file missing the latest migration", () => {
    const { sqlite } = openFileDatabase();
    const latest = sqlite
      .prepare("SELECT max(created_at) AS at FROM __drizzle_migrations")
      .get() as {
      at: number;
    };
    sqlite.prepare("DELETE FROM __drizzle_migrations WHERE created_at = ?").run(latest.at);
    expect(hasPendingMigrations(sqlite, MIGRATIONS_DIR)).toBe(true);
  });

  it("are found in a file with tables but no record of migrations", () => {
    const sqlite = new Database(":memory:");
    cleanups.push(() => sqlite.close());
    sqlite.exec("CREATE TABLE old (id integer)");
    expect(hasPendingMigrations(sqlite, MIGRATIONS_DIR)).toBe(true);
  });
});

describe("opening the database", () => {
  it("saves a copy first when an update is waiting, and not otherwise", () => {
    const backupDir = path.join(dir, "backups");
    const file = path.join(dir, "data", "workhub.sqlite");

    // A new file has nothing to lose.
    const first = openDatabase(file, { backupDir });
    expect(readdirSync(dir)).not.toContain("backups");
    // Up to date: nothing to save either.
    const latest = first.sqlite
      .prepare("SELECT max(created_at) AS at FROM __drizzle_migrations")
      .get() as { at: number };
    first.sqlite.prepare("DELETE FROM __drizzle_migrations WHERE created_at = ?").run(latest.at);
    first.sqlite.exec("INSERT INTO clients (name, group_id) VALUES ('Acme', 1)");
    first.sqlite.close();

    // The last migration is missing again, so opening must save a copy before running it.
    const second = openDatabase(file, { backupDir });
    cleanups.push(() => second.sqlite.close());
    const copies = readdirSync(backupDir);
    expect(copies).toHaveLength(1);
    expect(copies[0]).toMatch(/^workhub-\d{4}-\d{2}-\d{2}-\d{6}-before-update\.sqlite$/);
    // The copy is from before the update: it lacks the setting the last migration added.
    const copy = new Database(path.join(backupDir, copies[0]!), { readonly: true });
    expect(copy.prepare("SELECT name FROM clients WHERE name = 'Acme'").all()).toHaveLength(1);
    expect(
      (copy.prepare("PRAGMA table_info(settings)").all() as { name: string }[]).map((c) => c.name),
    ).toContain("backup_retention_days");
    copy.close();

    // Opened again with nothing to update: no new copy.
    second.sqlite.close();
    const third = openDatabase(file, { backupDir });
    cleanups.push(() => third.sqlite.close());
    expect(readdirSync(backupDir)).toHaveLength(1);
  });

  it("works without a backup folder, and in memory", () => {
    const { sqlite } = openDatabase(":memory:", { backupDir: path.join(dir, "backups") });
    sqlite.close();
    expect(readdirSync(dir)).toEqual([]);
  });
});

describe("daily backups", () => {
  it("make one at the start unless there is one from today, and prune", () => {
    const { sqlite, target } = openFileDatabase();
    createBackup(sqlite, target, { now: new Date(2026, 0, 1, 8, 0, 0) });
    const stop = startDailyBackups(sqlite, target, () => 14);
    const names = listBackups(target).map((backup) => backup.name);
    // Today's copy is new, and the one from January was pruned as it's old.
    expect(names).toHaveLength(1);
    expect(names[0]).not.toContain("2026-01-01");

    // Started again the same day: nothing new.
    const stopAgain = startDailyBackups(sqlite, target, () => 14);
    expect(listBackups(target)).toHaveLength(1);
    stop();
    stopAgain();
  });

  it("log a failure and go on", () => {
    const { sqlite, target } = openFileDatabase();
    // A file where the folder should be: the copy can't be made.
    writeFileSync(target.dir, "not a folder");
    expect(() => startDailyBackups(sqlite, target, () => 14)()).not.toThrow();
    expect(console.error).toHaveBeenCalled();
  });
});

describe("the backup routes", () => {
  it("say backups are off for a temporary database, and refuse to back up", async () => {
    const { app, sqlite } = createTestApp();
    const list = await request(app).get("/api/backups").expect(200);
    expect(list.body).toMatchObject({
      enabled: false,
      reason: "temporary database",
      folder: null,
      database: "live",
      retentionDays: 14,
      automatic: false,
      items: [],
    });
    const refused = await request(app).post("/api/backups").expect(409);
    expect(refused.body.error.code).toBe("backups_off");
    sqlite.close();
  });

  it("say why when BACKUP_DIR is empty", async () => {
    const { app, sqlite } = createTestApp({
      DATABASE_PATH: path.join(dir, "a.sqlite"),
      BACKUP_DIR: "",
    });
    expect((await request(app).get("/api/backups")).body.reason).toBe("BACKUP_DIR is empty");
    sqlite.close();
  });

  function appWithFolder(env: NodeJS.ProcessEnv = {}) {
    const config = loadConfig({
      DATABASE_PATH: path.join(dir, "data", "workhub.sqlite"),
      DEV_DATABASE_PATH: path.join(dir, "data", "workhub-dev.sqlite"),
      BACKUP_DIR: path.join(dir, "backups"),
      ...env,
    });
    const { db, sqlite } = openDatabase(config.databasePath);
    cleanups.push(() => sqlite.close());
    const app = createApp({ db, config, logRequests: false, logChanges: false });
    return { app, config };
  }

  it("make a backup, list it, and prune with the days kept", async () => {
    const { app } = appWithFolder();
    expect((await request(app).get("/api/backups").expect(200)).body).toMatchObject({
      enabled: true,
      reason: null,
      folder: path.join(dir, "backups"),
      automatic: true,
      items: [],
    });

    // An old copy, which the new one's pruning deletes (14 days kept).
    mkdirSync(path.join(dir, "backups"), { recursive: true });
    const old = path.join(dir, "backups", "workhub-2020-01-01-080000.sqlite");
    writeFileSync(old, "old");

    const created = await request(app).post("/api/backups").expect(201);
    expect(created.body.name).toMatch(/^workhub-\d{4}-\d{2}-\d{2}-\d{6}\.sqlite$/);
    expect(created.body.size).toBeGreaterThan(0);

    const list = (await request(app).get("/api/backups").expect(200)).body;
    expect(list.items).toEqual([created.body]);
    expect(readdirSync(path.join(dir, "backups"))).not.toContain(
      "workhub-2020-01-01-080000.sqlite",
    );
  });

  it("delete older backups right away when fewer days are kept", async () => {
    const { app } = appWithFolder();
    const folder = path.join(dir, "backups");
    mkdirSync(folder, { recursive: true });
    const day = (daysAgo: number) => {
      const moment = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
      return backupName(path.join(dir, "data", "workhub.sqlite"), moment);
    };
    for (const daysAgo of [0, 5, 20]) writeFileSync(path.join(folder, day(daysAgo)), "x");

    await request(app).patch("/api/settings").send({ backupRetentionDays: 30 }).expect(200);
    expect(readdirSync(folder)).toHaveLength(3);
    await request(app).patch("/api/settings").send({ backupRetentionDays: 10 }).expect(200);
    expect(readdirSync(folder).sort()).toEqual([day(5), day(0)].sort());
  });

  it("copy the dev database under its own name, by hand only", async () => {
    const { app } = appWithFolder({ npm_lifecycle_event: "dev" });
    const list = (await request(app).get("/api/backups").expect(200)).body;
    expect(list).toMatchObject({ database: "dev", automatic: false, enabled: true });
    const created = await request(app).post("/api/backups").expect(201);
    expect(created.body.name).toMatch(/^workhub-dev-/);
  });
});
