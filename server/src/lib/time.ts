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

/** The time zone this computer is set to, e.g. "Europe/Warsaw". */
export function serverTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

// Building a date formatter is slow compared with using one, so each time zone gets one, once.
const formatters = new Map<string, Intl.DateTimeFormat>();

/**
 * The calendar date of a moment in a time zone. A task finished at 23:30 UTC on a Sunday was
 * finished on Monday in Warsaw: dateInZone(new Date("2026-11-29T23:30:00Z"), "Europe/Warsaw")
 * is "2026-11-30".
 */
export function dateInZone(moment: Date, timeZone: string): string {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    formatters.set(timeZone, formatter);
  }
  const parts = formatter.formatToParts(moment);
  const part = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

/** The Monday of the week a date is in: mondayOf("2026-11-29"), a Sunday, is "2026-11-23". */
export function mondayOf(date: string): string {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay(); // 0 is Sunday
  return addDays(date, -((weekday + 6) % 7));
}

/** Days between two moments, as a fraction: 36 hours is 1.5. */
export function daysBetween(from: string, to: string): number {
  return (new Date(to).getTime() - new Date(from).getTime()) / DAY_MS;
}
