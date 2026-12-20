// npm run db:copy-live (and npm run dev --db=prod, before it starts): makes the dev database a
// fresh copy of the live one, so development works on your real data without being able to
// change it. The live file is only read. The old dev copy is kept as workhub-dev.previous.sqlite.
// Safe while `npm start` is running; stop `npm run dev` first.
import type { Health } from "@workhub/shared";
import { loadConfig, loadEnvFile } from "../config";
import { copyLiveIntoDev } from "../db/copy";

loadEnvFile();
const config = loadConfig();

// A dev server would carry on with the old file, so ask it to stop first. It has a port of its own.
const devPort = loadConfig({ ...process.env, npm_lifecycle_event: "dev" }).port;
const running = await fetch(`http://localhost:${devPort}/api/health`)
  .then((response) => response.json() as Promise<Health>)
  .catch(() => null);
if (running?.database === "dev") {
  console.error(
    "npm run dev is running on the dev database. Stop it (Ctrl+C), then run this again.",
  );
  process.exit(1);
}

try {
  const { previous } = await copyLiveIntoDev(config);
  console.log(`Copied the live database (${config.liveDatabasePath})`);
  console.log(`         to the dev one (${config.devDatabasePath}).`);
  if (previous) console.log(`The dev database as it was is in ${previous}.`);
} catch (error) {
  console.error(`Couldn't copy the database: ${(error as Error).message}`);
  process.exit(1);
}
