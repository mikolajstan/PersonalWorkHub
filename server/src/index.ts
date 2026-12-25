// Starts the server: read the settings, open the database, listen for requests.
import { existsSync } from "node:fs";
import path from "node:path";
import { createApp, createTerminalManager } from "./app";
import { loadConfig, loadEnvFile } from "./config";
import { openDatabase } from "./db";
import { copyLiveIntoDev } from "./db/copy";
import { log, logError, setLogRetentionDays, startLogFiles, stopLogFiles } from "./lib/log";
import { startDailyBackups } from "./services/backups";
import { getSettings } from "./services/settings";
import { attachTerminalSocket } from "./terminal/socket";

loadEnvFile();
const config = loadConfig();
// The log files start first, so the database's messages are in them too. How many days of files
// to keep is a setting in the database, so old files are only cleared once it's open.
if (config.logDir) startLogFiles(config.logDir, null, config.database);
// The first time npm run dev starts, the dev database begins as a copy of the live one.
const copiedLive =
  config.database === "dev" &&
  !existsSync(config.databasePath) &&
  existsSync(config.liveDatabasePath);
if (copiedLive) await copyLiveIntoDev(config);
const { db, sqlite } = openDatabase(config.databasePath, {
  backupDir: config.backupDir,
});
const { logRetentionDays } = getSettings(db);
setLogRetentionDays(logRetentionDays);
// A copy every day, for the live database only: dev data is a copy already, and "Back up now"
// in Settings still works there.
const stopBackups =
  config.database === "live" && config.backupDir
    ? startDailyBackups(
        sqlite,
        { dir: config.backupDir, databaseFile: config.databasePath },
        () => getSettings(db).backupRetentionDays,
      )
    : null;
const terminal = createTerminalManager(config);
const app = createApp({ db, config, terminal });

const server = app.listen(config.port, config.host, (error) => {
  if (error) {
    const inUse = (error as NodeJS.ErrnoException).code === "EADDRINUSE";
    logError(
      "server",
      inUse
        ? `Port ${config.port} is already in use. Stop the other program, or pick another port with ${config.database === "dev" ? "DEV_PORT" : "PORT"} in .env.`
        : `The server could not start: ${error.message}`,
    );
    process.exit(1);
  }

  const shownHost = ["127.0.0.1", "0.0.0.0", "::"].includes(config.host)
    ? "localhost"
    : config.host;
  const url = `http://${shownHost}:${config.port}`;
  log("server", `Work Hub API: ${url}/api (docs at ${url}/api/docs)`);
  log("server", `Database:     ${config.databasePath} (${config.database})`);
  if (copiedLive) log("server", `              made now as a copy of the live data`);
  if (config.database === "dev") {
    log("server", `              npm run dev --db=prod starts on a fresh copy of the live data`);
  }
  if (config.webDevPort) {
    log(
      "server",
      `Web app:      http://${shownHost}:${config.webDevPort} (pages on port ${config.port} go there)`,
    );
  } else if (existsSync(path.join(config.webDistDir, "index.html"))) {
    log("server", `Built app:    ${url}`);
  }
  if (config.backupDir) {
    // The dev copy gets no daily copies, only those made with Back up now in Settings.
    const when = stopBackups
      ? `a copy a day, kept ${getSettings(db).backupRetentionDays} days, changed in Settings`
      : "only when you press Back up now in Settings";
    log("server", `Backups:      ${config.backupDir} (${when})`);
  } else {
    log("server", `Backups:      off`);
  }
  if (config.logDir) {
    log(
      "server",
      `Log files:    ${config.logDir} (kept ${logRetentionDays} days, changed in Settings)`,
    );
  }
  log("server", `Log level:    ${config.logLevel} (switch debug on or off in Settings)`);
});

// The terminal's WebSocket, and the terminals that stayed open while the server restarted.
attachTerminalSocket(server, {
  manager: terminal,
  isEnabled: () => getSettings(db).terminalEnabled,
  ports: [config.port, ...(config.webDevPort ? [config.webDevPort] : [])],
});
void terminal.reconnect();

// Close the database cleanly when the server is stopped (Ctrl+C, or tsx restarting it).
function shutdown(): void {
  stopBackups?.();
  terminal.close();
  server.close();
  sqlite.close();
  void stopLogFiles().then(() => process.exit(0));
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
