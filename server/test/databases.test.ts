import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadConfig } from "../src/config";
import { copyDatabase } from "../src/db/copy";

describe("which database", () => {
  it("is the live one unless the dev one is asked for", () => {
    const live = loadConfig({});
    expect(live.database).toBe("live");
    expect(live.databasePath).toMatch(/data[\\/]workhub\.sqlite$/);

    const dev = loadConfig({ WORKHUB_DB: "dev" });
    expect(dev.database).toBe("dev");
    expect(dev.databasePath).toMatch(/data[\\/]workhub-dev\.sqlite$/);
    expect(dev.liveDatabasePath).toBe(live.databasePath);

    expect(loadConfig({ WORKHUB_DB: "prod" }).database).toBe("live");
  });

  it("can be moved with DATABASE_PATH and DEV_DATABASE_PATH", () => {
    const env = { DATABASE_PATH: "data/real.sqlite", DEV_DATABASE_PATH: "data/try.sqlite" };
    expect(loadConfig(env).databasePath).toMatch(/real\.sqlite$/);
    expect(loadConfig({ ...env, WORKHUB_DB: "dev" }).databasePath).toMatch(/try\.sqlite$/);
  });

  it("refuses a name it doesn't know", () => {
    expect(() => loadConfig({ WORKHUB_DB: "staging" })).toThrow(/dev or prod/);
  });
});

describe("copyDatabase", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), "workhub-copy-"));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const count = (file: string) => {
    const db = new Database(file, { readonly: true });
    try {
      return db.prepare("SELECT count(*) FROM tasks").pluck().get();
    } finally {
      db.close();
    }
  };

  it("copies a database that's open, changes not yet in the file included, and keeps the old copy", async () => {
    const live = path.join(dir, "workhub.sqlite");
    const dev = path.join(dir, "workhub-dev.sqlite");
    // Like the running server: WAL mode, with the latest change only in the -wal file.
    const server = new Database(live);
    server.pragma("journal_mode = WAL");
    server.pragma("wal_autocheckpoint = 0");
    server.exec("CREATE TABLE tasks (title TEXT); INSERT INTO tasks VALUES ('one');");

    expect(await copyDatabase(live, dev)).toEqual({ previous: null });
    expect(count(dev)).toBe(1);

    server.exec("INSERT INTO tasks VALUES ('two')");
    const { previous } = await copyDatabase(live, dev);
    server.close();

    expect(previous).toBe(path.join(dir, "workhub-dev.previous.sqlite"));
    expect(count(dev)).toBe(2);
    expect(count(previous!)).toBe(1);
    expect(existsSync(`${dev}.partial`)).toBe(false);
  });

  it("says so when there's nothing to copy", async () => {
    await expect(
      copyDatabase(path.join(dir, "missing.sqlite"), path.join(dir, "dev.sqlite")),
    ).rejects.toThrow(/no database/);
  });
});
