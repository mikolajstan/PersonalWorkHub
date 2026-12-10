// Starts the server: read the settings, open the database, listen for requests.
import { existsSync } from "node:fs";
import path from "node:path";
import { createApp } from "./app";
import { loadConfig, loadEnvFile } from "./config";
import { openDatabase } from "./db";
import { log, logError, startLogFiles, stopLogFiles } from "./lib/log";

loadEnvFile();
const config = loadConfig();
if (config.logDir) startLogFiles(config.logDir, config.logRetentionDays);
const { db, sqlite } = openDatabase(config.databasePath);
const app = createApp({ db, config });

const server = app.listen(config.port, config.host, (error) => {
  if (error) {
    const inUse = (error as NodeJS.ErrnoException).code === "EADDRINUSE";
    logError(
      inUse
        ? `Port ${config.port} is already in use. Stop the other program, or pick another port with PORT in .env.`
        : `The server could not start: ${error.message}`,
    );
    process.exit(1);
  }

  const shownHost = ["127.0.0.1", "0.0.0.0", "::"].includes(config.host)
    ? "localhost"
    : config.host;
  const url = `http://${shownHost}:${config.port}`;
  log(`Work Hub API: ${url}/api (docs at ${url}/api/docs)`);
  log(`Database:     ${config.databasePath}`);
  if (config.webDevPort) {
    log(
      `Web app:      http://${shownHost}:${config.webDevPort} (pages on port ${config.port} go there)`,
    );
  } else if (existsSync(path.join(config.webDistDir, "index.html"))) {
    log(`Built app:    ${url}`);
  }
  if (config.logDir) {
    log(`Log files:    ${config.logDir} (kept ${config.logRetentionDays} days)`);
  }
  log(`Log level:    ${config.logLevel} (switch debug on or off in Settings)`);
});

// Close the database cleanly when the server is stopped (Ctrl+C, or tsx restarting it).
function shutdown(): void {
  server.close();
  sqlite.close();
  void stopLogFiles().then(() => process.exit(0));
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
