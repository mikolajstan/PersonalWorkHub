import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { LOG_LEVELS, type LogLevel } from "@workhub/shared";
import type { AgentConfig } from "./lib/agent";

/** The repository root (this file is in server/src). */
export const ROOT_DIR = path.resolve(import.meta.dirname, "../..");

/**
 * Which database the server opens: the live one with your real data (npm start), or the dev
 * one, a copy to try changes on (npm run dev). Development mode never opens the live one: data
 * only ever goes from live to dev (npm run db:copy-live), never back.
 */
export type DatabaseName = "live" | "dev";

export interface Config {
  host: string;
  port: number;
  /** Which database is open: always "dev" under npm run dev, "live" otherwise. */
  database: DatabaseName;
  /** Absolute path of the SQLite file, or ":memory:" for a throwaway database (used in tests). */
  databasePath: string;
  /** The live database's file, also under npm run dev: the dev one is made as its copy. */
  liveDatabasePath: string;
  /** The dev database's file. */
  devDatabasePath: string;
  /** Host names allowed in the Host header, in addition to localhost. See http/host-check.ts. */
  allowedHosts: string[];
  /** Folder with the built web app (npm run build). Served by the API server when it exists. */
  webDistDir: string;
  /**
   * Set while running `npm run dev`. Vite then serves the web app on port 5310, so this server
   * sends page requests there instead of serving an old build from web/dist.
   */
  webDevPort: number | null;
  version: string;
  /** The log's level when the server starts. Settings can change it while it runs (lib/log.ts). */
  logLevel: LogLevel;
  /**
   * Folder for the daily log files, or null to keep the log in the terminal only. How many days
   * are kept is a setting (Settings, or logRetentionDays in /api/settings).
   */
  logDir: string | null;
  /**
   * Folder for the database backups, or null when backups are off: BACKUP_DIR is empty, or the
   * database is a throwaway one in memory. How many days are kept is a setting (Settings, or
   * backupRetentionDays in /api/settings).
   */
  backupDir: string | null;
  terminal: TerminalConfig;
  /** The claude command that writes the review's summaries (lib/agent.ts). */
  summaryAgent: AgentConfig;
}

/** The in-app terminal (src/terminal). It's switched on and off in Settings. */
export interface TerminalConfig {
  /** The folder it starts in: TERMINAL_FOLDER, or the repository root. */
  folder: string;
  /** What it runs when it opens: TERMINAL_COMMAND, or claude. Empty means just the shell. */
  command: string;
  /**
   * Where the terminal host listens: a socket file (a named pipe on Windows) only you can open.
   * The host is a separate process that owns the terminal, so it outlives server restarts.
   */
  socketPath: string;
  /** A file with the secret the host asks for, so only this server can talk to it. */
  tokenPath: string;
  /** The file that points claude in the terminal at the MCP server (terminal/mcp-config.ts). */
  mcpConfigPath: string;
}

/** Reads a .env file at the repository root into process.env, if there is one. */
export function loadEnvFile(): void {
  const file = path.join(ROOT_DIR, ".env");
  if (existsSync(file)) process.loadEnvFile(file);
}

/** The port Vite serves the web app on during development (web/vite.config.ts). */
const WEB_DEV_PORT = 5310;

/** Builds the configuration from environment variables, falling back to defaults. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  // npm tells a script its own name; "dev" is the server's `npm run dev` (server/package.json),
  // which is also what the root `npm run dev` runs. It always gets the dev database.
  const development = env.npm_lifecycle_event === "dev";
  const resolve = (file: string) => (file === ":memory:" ? file : path.resolve(ROOT_DIR, file));
  const liveDatabasePath = resolve(env.DATABASE_PATH ?? "data/workhub.sqlite");
  const devDatabasePath = resolve(env.DEV_DATABASE_PATH ?? "data/workhub-dev.sqlite");
  if (devDatabasePath === liveDatabasePath && liveDatabasePath !== ":memory:") {
    throw new Error(
      `DEV_DATABASE_PATH and DATABASE_PATH are the same file (${liveDatabasePath}). The dev database must be a separate file, so development never changes the live data.`,
    );
  }
  // Dev has a port of its own, so it runs next to npm start without either taking the other's.
  const livePort = parsePort("PORT", env.PORT, 4310);
  const port = development ? parsePort("DEV_PORT", env.DEV_PORT, 4320) : livePort;
  if (development && port === livePort) {
    throw new Error(
      `DEV_PORT and PORT are the same port (${port}). npm run dev needs a port of its own, so it can run next to npm start.`,
    );
  }
  return {
    host: env.HOST ?? "127.0.0.1",
    port,
    database: development ? "dev" : "live",
    databasePath: development ? devDatabasePath : liveDatabasePath,
    liveDatabasePath,
    devDatabasePath,
    allowedHosts: (env.ALLOWED_HOSTS ?? "")
      .split(",")
      .map((host) => host.trim())
      .filter(Boolean),
    webDistDir: path.join(ROOT_DIR, "web", "dist"),
    webDevPort: development ? WEB_DEV_PORT : null,
    version: readVersion(),
    logLevel: parseLogLevel(env.LOG_LEVEL),
    logDir: env.LOG_DIR === "" ? null : path.resolve(ROOT_DIR, env.LOG_DIR ?? "data/logs"),
    backupDir:
      env.BACKUP_DIR === "" || (development ? devDatabasePath : liveDatabasePath) === ":memory:"
        ? null
        : path.resolve(ROOT_DIR, env.BACKUP_DIR ?? "data/backups"),
    terminal: terminalConfig(env, development ? "dev" : "live", port),
    summaryAgent: {
      command: env.SUMMARY_COMMAND?.trim() || "claude",
      model: env.SUMMARY_MODEL?.trim() || "haiku",
    },
  };
}

function terminalConfig(env: NodeJS.ProcessEnv, database: DatabaseName, port: number) {
  const folder = env.TERMINAL_FOLDER?.trim()
    ? path.resolve(ROOT_DIR, env.TERMINAL_FOLDER.trim().replace(/^~(?=$|[\\/])/, os.homedir()))
    : ROOT_DIR;
  // One host per copy of the app and database, so dev and live never share a terminal.
  const id = createHash("sha256")
    .update(`${ROOT_DIR}|${database}|${port}`)
    .digest("hex")
    .slice(0, 12);
  const name = `workhub-terminal-${id}`;
  return {
    folder,
    command: env.TERMINAL_COMMAND ?? "claude",
    socketPath:
      process.platform === "win32"
        ? `\\\\.\\pipe\\${name}`
        : path.join(os.tmpdir(), `${name}.sock`),
    tokenPath: path.join(os.tmpdir(), `${name}.token`),
    // Also one per copy of the app: the dev app's chats must get the dev server's address.
    mcpConfigPath: path.join(os.tmpdir(), `${name}.mcp.json`),
  };
}

function parsePort(name: string, value: string | undefined, fallback: number): number {
  if (value === undefined || value === "") return fallback;
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`${name} must be a number between 1 and 65535, got "${value}"`);
  }
  return port;
}

function parseLogLevel(value: string | undefined): LogLevel {
  if (value === undefined || value === "") return "info";
  const level = value.toLowerCase();
  if (!LOG_LEVELS.includes(level as LogLevel)) {
    throw new Error(`LOG_LEVEL must be one of ${LOG_LEVELS.join(", ")}, got "${value}"`);
  }
  return level as LogLevel;
}

function readVersion(): string {
  const pkg = JSON.parse(readFileSync(path.join(ROOT_DIR, "package.json"), "utf8")) as {
    version: string;
  };
  return pkg.version;
}
