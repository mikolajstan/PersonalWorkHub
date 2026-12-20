// The app's look (#theme): "classic" is Mantine's plain style, "glass" is the Liquid Glass style
// (frosted see-through panels over a soft coloured background). It's separate from light/dark,
// which Mantine keeps: each look has both.
//
// The choice is kept in this browser's localStorage, like Mantine's light/dark choice, because it
// is about this screen rather than the data: another computer can keep its own look.
import { useSyncExternalStore } from "react";

export const APP_THEMES = ["classic", "glass"] as const;
export type AppTheme = (typeof APP_THEMES)[number];

const STORAGE_KEY = "workhub.theme";
const listeners = new Set<() => void>();

const isAppTheme = (value: unknown): value is AppTheme => APP_THEMES.includes(value as AppTheme);

export function readAppTheme(): AppTheme {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return isAppTheme(saved) ? saved : "classic";
  } catch {
    return "classic";
  }
}

/** Puts the look on <html data-theme="...">, which glass.css hangs all its styles on. */
export function applyAppTheme(theme: AppTheme) {
  document.documentElement.dataset.theme = theme;
}

export function setAppTheme(theme: AppTheme) {
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Private windows can refuse storage: the look still changes until the page reloads.
  }
  applyAppTheme(theme);
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // A change made in another tab of the app arrives as a "storage" event.
  const onStorage = (event: StorageEvent) => {
    if (event.key !== STORAGE_KEY) return;
    applyAppTheme(readAppTheme());
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** The current look, kept up to date when it changes here or in another tab. */
export function useAppTheme(): AppTheme {
  return useSyncExternalStore(subscribe, readAppTheme, () => "classic");
}
