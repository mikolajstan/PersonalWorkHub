import type { Task } from "@workhub/shared";

// Which alerts were already shown, so reloading the page or opening a second tab doesn't show
// them again. They're kept in the browser's localStorage, by task and alert time: moving an
// alert to another time (snoozing it) makes it a new alert.
const STORAGE_KEY = "workhub.notifiedAlerts";
const FORGET_AFTER_MS = 30 * 24 * 60 * 60 * 1000;

// Also kept in memory, for browsers where localStorage is blocked (some private windows).
const shownThisSession = new Set<string>();

/** A task's alert: which task, and when. */
type Alert = Pick<Task, "id" | "remindAt">;

const keyOf = (alert: Alert) => `${alert.id}@${alert.remindAt}`;

function load(): Record<string, number> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
    return value && typeof value === "object" ? (value as Record<string, number>) : {};
  } catch {
    return {};
  }
}

export function alreadyNotified(alert: Alert): boolean {
  return shownThisSession.has(keyOf(alert)) || keyOf(alert) in load();
}

/**
 * Marks an alert as shown. The watcher calls it when it shows one; the alert field calls it
 * when you set an alert time that has already passed, so that one never pops up.
 */
export function rememberNotified(alert: Alert): void {
  shownThisSession.add(keyOf(alert));
  try {
    const now = Date.now();
    const recent = Object.entries(load()).filter(([, shownAt]) => now - shownAt < FORGET_AFTER_MS);
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(Object.fromEntries([...recent, [keyOf(alert), now]])),
    );
  } catch {
    // Storage is blocked or full. This tab still remembers, through shownThisSession.
  }
}
