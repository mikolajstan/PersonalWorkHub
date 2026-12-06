import { localDate } from "./time";

/** "2026-12-06 14:05:09": the date and time in this computer's time zone, for log lines. */
export function logTimestamp(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${localDate(date)} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/** Prints a line to the server log, e.g. "[2026-12-06 14:05:09] Database: ...". */
export function log(message: string): void {
  console.log(`[${logTimestamp()}] ${message}`);
}

/** Prints a line to the error log, with the error itself (and its stack) below it. */
export function logError(message: string, error?: unknown): void {
  if (error === undefined) console.error(`[${logTimestamp()}] ${message}`);
  else console.error(`[${logTimestamp()}] ${message}`, error);
}
