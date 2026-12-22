// Which keys do what, in this browser. Only what differs from the default is kept, in
// localStorage, so a default changed later reaches everyone who never changed it. A change applies
// at once everywhere, also in other tabs of the app.
import { useSyncExternalStore } from "react";
import { SHORTCUT_ACTIONS, SHORTCUT_IDS, type ShortcutId } from "./actions";
import { localCombo } from "./keys";

const STORAGE_KEY = "workhub.shortcuts";

/** Null: no keys, as it was switched off or never had any. */
export type Bindings = Record<ShortcutId, string | null>;
type Overrides = Partial<Bindings>;

function read(): Overrides {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
    if (typeof saved !== "object" || saved === null) return {};
    return Object.fromEntries(
      Object.entries(saved).filter(
        ([id, keys]) =>
          SHORTCUT_IDS.includes(id as ShortcutId) && (keys === null || typeof keys === "string"),
      ),
    ) as Overrides;
  } catch {
    return {};
  }
}

const local = (keys: string | null) => (keys === null ? null : localCombo(keys));

/** The keys an action starts with, on this computer. */
export const defaultKeys = (id: ShortcutId) => local(SHORTCUT_ACTIONS[id].keys);

/** The user's own keys win: an unchanged action whose default is among them gets none. */
function withDefaults(overrides: Overrides): Bindings {
  const taken = new Set(Object.values(overrides).map(local));
  const unchanged = (keys: string | null) => (taken.has(keys) ? null : keys);
  return Object.fromEntries(
    SHORTCUT_IDS.map((id) => {
      const own = overrides[id];
      return [id, own === undefined ? unchanged(defaultKeys(id)) : local(own)];
    }),
  ) as Bindings;
}

let overrides = read();
let bindings = withDefaults(overrides);
const listeners = new Set<() => void>();

function update(next: Overrides) {
  overrides = next;
  bindings = withDefaults(next);
  listeners.forEach((listener) => listener());
}

window.addEventListener("storage", (event) => {
  if (event.key === STORAGE_KEY || event.key === null) update(read());
});

function save(next: Overrides) {
  try {
    if (Object.keys(next).length === 0) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Private windows can refuse storage: the change still works until the page reloads.
  }
  update(next);
}

/** Changes an action's keys; null switches it off. */
export function setBinding(id: ShortcutId, keys: string | null) {
  const next = { ...overrides, [id]: keys };
  if (keys === defaultKeys(id)) delete next[id];
  save(next);
}

export const resetAllBindings = () => save({});

export const getBindings = () => bindings;

export function useBindings(): Bindings {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, getBindings);
}
