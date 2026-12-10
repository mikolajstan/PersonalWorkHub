import { createWriteStream, mkdirSync, readdirSync, rmSync, type WriteStream } from "node:fs";
import path from "node:path";
import { inspect, styleText } from "node:util";
import type { LogLevel } from "@workhub/shared";
import { addDays, localDate } from "./time";

/*
 * The server log. Each entry is one line, starting with the local date and time and a level:
 *
 *   [2026-12-10 21:30:12] INFO  GET /api/tasks 200 (1.2 ms)
 *   [2026-12-10 21:30:15] DEBUG GET /api/health 200 (0.3 ms)
 *
 * Entries go to the terminal (in colour when it shows colour) and, once startLogFiles has run,
 * to one file per day. Debug entries only show while the log's level is "debug": LOG_LEVEL in
 * .env sets it when the server starts, and the switch in Settings changes it while it runs.
 */

/** How important an entry is. Only debug entries depend on the log's level. */
type EntryLevel = "error" | "warn" | "info" | "debug";

// Padded to the same width, so the messages line up.
const LABELS: Record<EntryLevel, string> = {
  error: "ERROR",
  warn: "WARN ",
  info: "INFO ",
  debug: "DEBUG",
};
const COLORS = { error: "red", warn: "yellow", info: "green", debug: "gray" } as const;

let level: LogLevel = "info";
let files: DailyLogFiles | null = null;

export function getLogLevel(): LogLevel {
  return level;
}

/** Changes how much the log shows, from now on. */
export function setLogLevel(next: LogLevel, { announce = false } = {}): void {
  if (next === level) return;
  level = next;
  if (announce) log(`Log level: ${next}`);
}

export function isDebugLogging(): boolean {
  return level === "debug";
}

/** "2026-12-06 14:05:09": the date and time in this computer's time zone, for log lines. */
export function logTimestamp(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${localDate(date)} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/** Something worth knowing, e.g. a request, or where the database is. */
export function log(message: string): void {
  write("info", message);
}

/** Detail that only shows while the log's level is "debug". */
export function logDebug(message: string): void {
  write("debug", message);
}

/** Something went wrong, but the server carries on as usual. */
export function logWarn(message: string): void {
  write("warn", message);
}

/** Something failed, with the error itself (and its stack) below the line. */
export function logError(message: string, error?: unknown): void {
  write("error", message, error);
}

function write(entryLevel: EntryLevel, message: string, error?: unknown): void {
  if (entryLevel === "debug" && level !== "debug") return;
  const now = new Date();
  const stamp = `[${logTimestamp(now)}]`;
  const label = LABELS[entryLevel];
  const detail = error === undefined ? "" : `\n${inspect(error)}`;

  const print = entryLevel === "error" || entryLevel === "warn" ? console.error : console.log;
  print(
    useColor()
      ? `${styleText("dim", stamp)} ${styleText(COLORS[entryLevel], label)} ${message}${detail}`
      : `${stamp} ${label} ${message}${detail}`,
  );
  files?.write(now, `${stamp} ${label} ${message}${detail}\n`);
}

/**
 * Colour only when the output is a terminal, unless NO_COLOR asks for none or FORCE_COLOR asks
 * for it anyway (npm run dev's concurrently sets FORCE_COLOR, as it passes the output on).
 */
function useColor(): boolean {
  if (process.env.NO_COLOR) return false;
  if (process.env.FORCE_COLOR !== undefined) return process.env.FORCE_COLOR !== "0";
  return process.stdout.isTTY === true;
}

/**
 * Also writes the log to files in `dir`, one per day (workhub-2026-12-10.log), and deletes the
 * ones older than `keepDays` days, today included. Called once when the server starts. Without
 * `keepDays`, no file is deleted until setLogRetentionDays says how many to keep (the number is
 * a setting in the database, which opens after the log).
 */
export function startLogFiles(dir: string, keepDays: number | null = null): void {
  files = new DailyLogFiles(dir, keepDays);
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

/** The name of a day's log file, and the pattern that finds them again. */
const fileName = (date: string) => `workhub-${date}.log`;
const FILE_PATTERN = /^workhub-(\d{4}-\d{2}-\d{2})\.log$/;

class DailyLogFiles {
  private date: string | null = null;
  private stream: WriteStream | null = null;

  constructor(
    private readonly dir: string,
    private keepDays: number | null,
  ) {
    mkdirSync(dir, { recursive: true });
  }

  keepFor(days: number): void {
    this.keepDays = days;
    this.removeOld(localDate());
  }

  write(now: Date, text: string): void {
    const date = localDate(now);
    // A new day (or the first entry): switch to that day's file, and clear out old ones.
    if (date !== this.date) {
      this.stream?.end();
      this.date = date;
      this.stream = createWriteStream(path.join(this.dir, fileName(date)), { flags: "a" });
      this.stream.on("error", (error) => {
        // Stop trying, and say so in the terminal only (writing it to the file would loop).
        files = null;
        console.error(`Couldn't write the log file, so the log only shows here: ${error.message}`);
      });
      this.removeOld(date);
    }
    this.stream!.write(text);
  }

  private removeOld(today: string): void {
    if (this.keepDays === null) return;
    const oldestKept = addDays(today, -(this.keepDays - 1));
    for (const name of readdirSync(this.dir)) {
      const date = FILE_PATTERN.exec(name)?.[1];
      if (date && date < oldestKept) rmSync(path.join(this.dir, name), { force: true });
    }
  }

  close(): Promise<void> {
    return new Promise((resolve) => (this.stream ? this.stream.end(resolve) : resolve()));
  }
}
