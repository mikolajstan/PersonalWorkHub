import { AsyncLocalStorage } from "node:async_hooks";
import { createWriteStream, mkdirSync, readdirSync, rmSync, type WriteStream } from "node:fs";
import path from "node:path";
import { inspect, styleText } from "node:util";
import type { LogLevel } from "@workhub/shared";
import type { DatabaseName } from "../config";
import { addDays, localDate } from "./time";

/*
 * The server log. Each entry is one line: the local date and time, a level, what the entry is
 * about (its kind), then the message:
 *
 *   [2026-12-10 21:30:12] INFO  Task     #24 "Fix the header": Status changed from To do to Waiting (by the app)
 *   [2026-12-10 21:30:14] WARN  Request  POST /api/task-notes/99/entries 404 not_found: …
 *   [2026-12-10 21:30:15] DEBUG Request  GET /api/health 200 (0.3 ms, 52 B, the app)
 *
 * Entries go to the terminal (in colour when it shows colour) and, once startLogFiles has run,
 * to one file per day. The dev database has files of its own, and each line in them says DEV
 * after the time, so they're never taken for the live ones. Debug entries only show while the log's level is "debug": LOG_LEVEL in
 * .env sets it when the server starts, and the switch in Settings changes it while it runs.
 */

/** How important an entry is. Only debug entries depend on the log's level. */
type EntryLevel = "error" | "warn" | "info" | "debug";

/** What an entry is about: the server itself, a request to the API, or a change to one thing. */
export type LogKind =
  | "server"
  | "request"
  | "terminal"
  | "backups"
  | "task"
  | "client"
  | "project"
  | "group"
  | "tag"
  | "status"
  | "settings";

// Padded to the same width, so the messages line up.
const LABELS: Record<EntryLevel, string> = {
  error: "ERROR",
  warn: "WARN ",
  info: "INFO ",
  debug: "DEBUG",
};
const COLORS = { error: "red", warn: "yellow", info: "green", debug: "gray" } as const;
const KINDS: Record<LogKind, string> = {
  server: "Server",
  request: "Request",
  terminal: "Terminal",
  backups: "Backups",
  task: "Task",
  client: "Client",
  project: "Project",
  group: "Group",
  tag: "Tag",
  status: "Status",
  settings: "Settings",
};
const KIND_WIDTH = Math.max(...Object.values(KINDS).map((label) => label.length));

let level: LogLevel = "info";
let files: DailyLogFiles | null = null;
let logChanges = false;

export function getLogLevel(): LogLevel {
  return level;
}

/** Changes how much the log shows, from now on. */
export function setLogLevel(next: LogLevel, { announce = false } = {}): void {
  if (next === level) return;
  level = next;
  if (announce) log("settings", `Log level: ${next}`);
}

export function isDebugLogging(): boolean {
  return level === "debug";
}

/** "2026-12-06 14:05:09": the date and time in this computer's time zone, for log lines. */
export function logTimestamp(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${localDate(date)} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/** Something worth knowing, e.g. where the database is, or a terminal that closed. */
export function log(kind: LogKind, message: string): void {
  write("info", kind, message);
}

/** Detail that only shows while the log's level is "debug". */
export function logDebug(kind: LogKind, message: string): void {
  write("debug", kind, message);
}

/** Something went wrong, but the server carries on as usual (e.g. a request it refused). */
export function logWarn(kind: LogKind, message: string): void {
  write("warn", kind, message);
}

/** Something failed, with the error itself (and its stack) below the line. */
export function logError(kind: LogKind, message: string, error?: unknown): void {
  write("error", kind, message, error);
}

/** Whether changes are written to the log (logChange). The server turns it on; tests don't. */
export function setChangeLogging(enabled: boolean): void {
  logChanges = enabled;
}

export function isChangeLogging(): boolean {
  return logChanges;
}

/** Who sent the request being handled, for logChange. */
const currentSender = new AsyncLocalStorage<string>();

/** Runs `fn` (the rest of a request) knowing who sent it: see http/sender.ts. */
export function runWithSender<T>(sender: string, fn: () => T): T {
  return currentSender.run(sender, fn);
}

/** Who sent the request being handled (http/sender.ts), or undefined outside a request. */
export function requestSender(): string | undefined {
  return currentSender.getStore();
}

/**
 * A change that was saved, in words, with who made it when a request did:
 * `Client #3 "Acme": Name changed from … (by claude-agent (task #72))`.
 */
export function logChange(kind: LogKind, message: string): void {
  if (!logChanges) return;
  const sender = currentSender.getStore();
  write("info", kind, sender ? `${message} (by ${sender})` : message);
}

function write(entryLevel: EntryLevel, kind: LogKind, message: string, error?: unknown): void {
  if (entryLevel === "debug" && level !== "debug") return;
  const now = new Date();
  const stamp = `[${logTimestamp(now)}]`;
  const label = LABELS[entryLevel];
  const kindLabel = KINDS[kind].padEnd(KIND_WIDTH);
  const detail = error === undefined ? "" : `\n${inspect(error)}`;

  const print = entryLevel === "error" || entryLevel === "warn" ? console.error : console.log;
  print(
    colorWanted()
      ? `${styleText("dim", stamp)} ${styleText(COLORS[entryLevel], label)} ${styleText("bold", kindLabel)} ${message}${detail}`
      : `${stamp} ${label} ${kindLabel} ${message}${detail}`,
  );
  files?.write(now, stamp, `${label} ${kindLabel} ${message}${detail}`);
}

/**
 * Colour only when the output is a terminal, unless NO_COLOR asks for none or FORCE_COLOR asks
 * for it anyway (npm run dev's concurrently sets FORCE_COLOR, as it passes the output on).
 */
function colorWanted(): boolean {
  if (process.env.NO_COLOR) return false;
  if (process.env.FORCE_COLOR !== undefined) return process.env.FORCE_COLOR !== "0";
  return process.stdout.isTTY === true;
}

/**
 * Also writes the log to files in `dir`, one per day (workhub-2026-12-10.log, or
 * workhub-dev-2026-12-10.log for the dev database), and deletes this database's files older
 * than `keepDays` days, today included. Called once when the server starts. Without
 * `keepDays`, no file is deleted until setLogRetentionDays says how many to keep (the number is
 * a setting in the database, which opens after the log).
 */
export function startLogFiles(
  dir: string,
  keepDays: number | null = null,
  database: DatabaseName = "live",
): void {
  files = new DailyLogFiles(dir, keepDays, database);
}

/** Changes how many days of log files are kept, and deletes the older ones right away. */
export function setLogRetentionDays(days: number): void {
  files?.keepFor(days);
}

/** Stops writing log files; resolves once everything written so far is on disk. */
export function stopLogFiles(): Promise<void> {
  const current = files;
  files = null;
  return current ? current.close() : Promise.resolve();
}

/** What a day's log file is called before its date, for each database. */
const FILE_PREFIXES: Record<DatabaseName, string> = { live: "workhub-", dev: "workhub-dev-" };
/** What follows the prefix. Only the whole rest matches, so live never takes a dev file. */
const FILE_DATE = /^(\d{4}-\d{2}-\d{2})\.log$/;

class DailyLogFiles {
  private date: string | null = null;
  private stream: WriteStream | null = null;

  constructor(
    private readonly dir: string,
    private keepDays: number | null,
    private readonly database: DatabaseName,
  ) {
    mkdirSync(dir, { recursive: true });
  }

  keepFor(days: number): void {
    this.keepDays = days;
    this.removeOld(localDate());
  }

  write(now: Date, stamp: string, entry: string): void {
    const date = localDate(now);
    // A new day (or the first entry): switch to that day's file, and clear out old ones.
    if (date !== this.date) {
      this.stream?.end();
      this.date = date;
      this.stream = createWriteStream(
        path.join(this.dir, `${FILE_PREFIXES[this.database]}${date}.log`),
        { flags: "a" },
      );
      this.stream.on("error", (error) => {
        // Stop trying, and say so in the terminal only (writing it to the file would loop).
        files = null;
        console.error(`Couldn't write the log file, so the log only shows here: ${error.message}`);
      });
      this.removeOld(date);
    }
    const mark = this.database === "dev" ? " DEV" : "";
    this.stream!.write(`${stamp}${mark} ${entry}\n`);
  }

  private removeOld(today: string): void {
    if (this.keepDays === null) return;
    const oldestKept = addDays(today, -(this.keepDays - 1));
    const prefix = FILE_PREFIXES[this.database];
    for (const name of readdirSync(this.dir)) {
      if (!name.startsWith(prefix)) continue;
      const date = FILE_DATE.exec(name.slice(prefix.length))?.[1];
      if (date && date < oldestKept) rmSync(path.join(this.dir, name), { force: true });
    }
  }

  close(): Promise<void> {
    return new Promise((resolve) => (this.stream ? this.stream.end(resolve) : resolve()));
  }
}
