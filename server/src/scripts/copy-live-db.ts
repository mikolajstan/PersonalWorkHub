// npm run db:copy-live: makes the dev database a fresh copy of the live one, so `npm run dev`
// works on your real data without being able to change it. The old dev copy is kept as
// workhub-dev.previous.sqlite. Safe while `npm start` is running; stop `npm run dev` first.
import type { Health } from "@workhub/shared";
import { loadConfig, loadEnvFile } from "../config";
import { copyDatabase } from "../db/copy";

loadEnvFile();
const config = loadConfig({ ...process.env, WORKHUB_DB: "dev" });

// A dev server would carry on with the old file, so ask it to stop first.
const running = await fetch(`http://localhost:${config.port}/api/health`)
  .then((response) => response.json() as Promise<Health>)
  .catch(() => null);
if (running?.database === "dev") {
  console.error(
    "npm run dev is running on the dev database. Stop it (Ctrl+C), then run this again.",
  );
  process.exit(1);
}

try {
  const { previous } = await copyDatabase(config.liveDatabasePath, config.databasePath);
  console.log(`Copied the live database (${config.liveDatabasePath})`);
  console.log(`         to the dev one (${config.databasePath}).`);
  if (previous) console.log(`The dev database as it was is in ${previous}.`);
} catch (error) {
  console.error(`Couldn't copy the database: ${(error as Error).message}`);
  process.exit(1);
}
