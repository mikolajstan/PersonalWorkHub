import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadConfig } from "../src/config";
import { copyDatabase, copyLiveIntoDev } from "../src/db/copy";

describe("which database", () => {
  it("is the dev one under npm run dev, and the live one otherwise", () => {
    const live = loadConfig({ npm_lifecycle_event: "start" });
    expect(live.database).toBe("live");
    expect(live.databasePath).toMatch(/data[\\/]workhub\.sqlite$/);

    const dev = loadConfig({ npm_lifecycle_event: "dev" });
    expect(dev.database).toBe("dev");
    expect(dev.databasePath).toMatch(/data[\\/]workhub-dev\.sqlite$/);
    expect(dev.liveDatabasePath).toBe(live.databasePath);
  });

  it("can be moved with DATABASE_PATH and DEV_DATABASE_PATH, but never to the same file", () => {
    const env = { DATABASE_PATH: "data/real.sqlite", DEV_DATABASE_PATH: "data/try.sqlite" };
    expect(loadConfig(env).databasePath).toMatch(/real\.sqlite$/);
    expect(loadConfig({ ...env, npm_lifecycle_event: "dev" }).databasePath).toMatch(/try\.sqlite$/);
    expect(() =>
      loadConfig({ DATABASE_PATH: "data/one.sqlite", DEV_DATABASE_PATH: "./data/one.sqlite" }),
    ).toThrow(/same file/);
  });
});

describe("which port", () => {
  const dev = { npm_lifecycle_event: "dev" };

  it("is 4320 under npm run dev and 4310 otherwise, so both can run at once", () => {
    expect(loadConfig({ npm_lifecycle_event: "start" }).port).toBe(4310);
    expect(loadConfig(dev).port).toBe(4320);
  });

  it("is set with PORT for npm start and DEV_PORT for npm run dev, never the same", () => {
    expect(loadConfig({ PORT: "5000" }).port).toBe(5000);
    expect(loadConfig({ ...dev, PORT: "5000" }).port).toBe(4320);
    expect(loadConfig({ ...dev, DEV_PORT: "5001" }).port).toBe(5001);
    expect(() => loadConfig({ ...dev, DEV_PORT: "4310" })).toThrow(/same port/);
    expect(() => loadConfig({ ...dev, DEV_PORT: "nope" })).toThrow(/DEV_PORT must be a number/);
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

  it("only copies the live database into the dev one, never onto itself", async () => {
    const live = path.join(dir, "workhub.sqlite");
    const dev = path.join(dir, "workhub-dev.sqlite");
    const server = new Database(live);
    server.exec("CREATE TABLE tasks (title TEXT); INSERT INTO tasks VALUES ('real');");
    server.close();

    await copyLiveIntoDev({ liveDatabasePath: live, devDatabasePath: dev });
    expect(count(dev)).toBe(1);
    await expect(copyDatabase(live, path.join(dir, ".", "workhub.sqlite"))).rejects.toThrow(
      /onto itself/,
    );
  });

  it("says so when there's nothing to copy", async () => {
    await expect(
      copyDatabase(path.join(dir, "missing.sqlite"), path.join(dir, "dev.sqlite")),
    ).rejects.toThrow(/no database/);
  });
});
