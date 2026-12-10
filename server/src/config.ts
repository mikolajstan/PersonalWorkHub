import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { LOG_LEVELS, type LogLevel } from "@workhub/shared";

/** The repository root (this file is in server/src). */
export const ROOT_DIR = path.resolve(import.meta.dirname, "../..");

export interface Config {
  host: string;
  port: number;
  /** Absolute path of the SQLite file, or ":memory:" for a throwaway database (used in tests). */
  databasePath: string;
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
  /** Folder for the daily log files, or null to keep the log in the terminal only. */
  logDir: string | null;
  /** How many days of log files are kept, today included. */
  logRetentionDays: number;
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
  const databasePath = env.DATABASE_PATH ?? "data/workhub.sqlite";
  return {
    host: env.HOST ?? "127.0.0.1",
    port: parsePort(env.PORT, 4310),
    databasePath: databasePath === ":memory:" ? databasePath : path.resolve(ROOT_DIR, databasePath),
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
    logRetentionDays: parseDays(env.LOG_RETENTION_DAYS, 14),
  };
}

function parsePort(value: string | undefined, fallback: number): number {
  if (value === undefined || value === "") return fallback;
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`PORT must be a number between 1 and 65535, got "${value}"`);
  }
  return port;
}

function parseDays(value: string | undefined, fallback: number): number {
  if (value === undefined || value === "") return fallback;
  const days = Number(value);
  if (!Number.isInteger(days) || days < 1) {
    throw new Error(`LOG_RETENTION_DAYS must be a whole number of days, 1 or more, got "${value}"`);
  }
  return days;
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
