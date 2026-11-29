import type { Task } from "@workhub/shared";

// Which alerts were already shown, so reloading the page or opening a second tab doesn't show
// them again. They're kept in the browser's localStorage, by task and alert time: moving an
// alert to another time (snoozing it) makes it a new alert.
const STORAGE_KEY = "workhub.notifiedAlerts";
const FORGET_AFTER_MS = 30 * 24 * 60 * 60 * 1000;

// Also kept in memory, for browsers where localStorage is blocked (some private windows).
const shownThisSession = new Set<string>();

const keyOf = (task: Task) => `${task.id}@${task.remindAt}`;

function load(): Record<string, number> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
    return value && typeof value === "object" ? (value as Record<string, number>) : {};
  } catch {
    return {};
  }
}

export function alreadyNotified(task: Task): boolean {
  return shownThisSession.has(keyOf(task)) || keyOf(task) in load();
}

export function rememberNotified(task: Task): void {
  shownThisSession.add(keyOf(task));
  try {
    const now = Date.now();
    const recent = Object.entries(load()).filter(([, shownAt]) => now - shownAt < FORGET_AFTER_MS);
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(Object.fromEntries([...recent, [keyOf(task), now]])),
    );
  } catch {
    // Storage is blocked or full. This tab still remembers, through shownThisSession.
  }
}
