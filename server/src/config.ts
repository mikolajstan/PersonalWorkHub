import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { LOG_LEVELS, type LogLevel } from "@workhub/shared";

/** The repository root (this file is in server/src). */
export const ROOT_DIR = path.resolve(import.meta.dirname, "../..");

/**
 * Which database the server opens: the live one with your real data (npm start), or the dev
 * one, a copy to try changes on (npm run dev, unless started with --db=prod).
 */
export const DATABASES = ["live", "dev"] as const;
export type DatabaseName = (typeof DATABASES)[number];

export interface Config {
  host: string;
  port: number;
  /** Which database is open: "dev" under npm run dev (scripts/dev.mjs sets WORKHUB_DB). */
  database: DatabaseName;
  /** Absolute path of the SQLite file, or ":memory:" for a throwaway database (used in tests). */
  databasePath: string;
  /** Where the live database is, also when the dev one is open: the dev one starts as its copy. */
  liveDatabasePath: string;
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
  const database = parseDatabase(env.WORKHUB_DB);
  const resolve = (file: string) => (file === ":memory:" ? file : path.resolve(ROOT_DIR, file));
  const liveDatabasePath = resolve(env.DATABASE_PATH ?? "data/workhub.sqlite");
  return {
    host: env.HOST ?? "127.0.0.1",
    port: parsePort(env.PORT, 4310),
    database,
    databasePath:
      database === "dev"
        ? resolve(env.DEV_DATABASE_PATH ?? "data/workhub-dev.sqlite")
        : liveDatabasePath,
    liveDatabasePath,
    allowedHosts: (env.ALLOWED_HOSTS ?? "")
      .split(",")
      .map((host) => host.trim())
      .filter(Boolean),
    webDistDir: path.join(ROOT_DIR, "web", "dist"),
    // npm tells a script its own name; "dev" is the server's `npm run dev` (see server/package.json).
    webDevPort: env.npm_lifecycle_event === "dev" ? WEB_DEV_PORT : null,
    version: readVersion(),
    logLevel: parseLogLevel(env.LOG_LEVEL),
    logDir: env.LOG_DIR === "" ? null : path.resolve(ROOT_DIR, env.LOG_DIR ?? "data/logs"),
  };
}

function parseDatabase(value: string | undefined): DatabaseName {
  if (value === undefined || value === "") return "live";
  // "prod" is what --db=prod sends; it's the live database.
  const name = value.toLowerCase() === "prod" ? "live" : value.toLowerCase();
  if (!(DATABASES as readonly string[]).includes(name)) {
    throw new Error(`The database must be dev or prod (live), got "${value}"`);
  }
  return name as DatabaseName;
}

function parsePort(value: string | undefined, fallback: number): number {
  if (value === undefined || value === "") return fallback;
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`PORT must be a number between 1 and 65535, got "${value}"`);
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
