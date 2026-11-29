const DAY_MS = 24 * 60 * 60 * 1000;

/** The current moment as an ISO 8601 UTC string, the format every timestamp in the database uses. */
export function nowIso(): string {
  return new Date().toISOString();
}

/** Today's calendar date on this computer, e.g. "2026-11-29". */
export function localDate(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Adds days to a calendar date: addDays("2026-11-29", 7) is "2026-12-06". */
export function addDays(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/** The moment `days` days before `now`, as an ISO string. */
export function daysBefore(days: number, now = new Date()): string {
  return new Date(now.getTime() - days * DAY_MS).toISOString();
}

/** Converts a timestamp with any time zone offset to UTC; leaves null and undefined alone. */
export function toUtc<T extends string | null | undefined>(value: T): T {
  if (value === null || value === undefined) return value;
  return new Date(value).toISOString() as T;
}
