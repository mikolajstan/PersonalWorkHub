import { createApp } from "../src/app";
import { loadConfig } from "../src/config";
import { openDatabase } from "../src/db";

/**
 * A fresh app with an empty in-memory database, so tests never touch your real data. Both paths
 * are in memory: a test that acts as npm run dev would otherwise open data/workhub-dev.sqlite.
 */
export function createTestApp(env: NodeJS.ProcessEnv = {}) {
  const config = loadConfig({ DATABASE_PATH: ":memory:", DEV_DATABASE_PATH: ":memory:", ...env });
  const { db, sqlite } = openDatabase(config.databasePath);
  const app = createApp({ db, config, logRequests: false, logChanges: false });
  return { app, db, sqlite, config };
}
