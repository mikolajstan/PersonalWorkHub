// The tasks, clients and projects opened lately, newest first, kept in this browser. Only which
// ones: their titles are read from the API when shown.

export interface Opened {
  type: "task" | "client" | "project";
  id: number;
}

const STORAGE_KEY = "workhub.recent";
/** More than are shown, as the one open now and deleted ones are left out. */
const KEPT = 12;

export function readOpened(): Opened[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    if (!Array.isArray(saved)) return [];
    return (saved as Partial<Opened>[]).filter(
      (item): item is Opened =>
        ["task", "client", "project"].includes(item?.type ?? "") && Number.isInteger(item?.id),
    );
  } catch {
    return [];
  }
}

export function recordOpened(opened: Opened) {
  const others = readOpened().filter((item) => item.type !== opened.type || item.id !== opened.id);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([opened, ...others].slice(0, KEPT)));
  } catch {
    // Storage refused (a private window): the list stays as it was.
  }
}
