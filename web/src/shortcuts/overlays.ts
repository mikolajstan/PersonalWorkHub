// Whether the command bar or the list of shortcuts is open. Kept outside React's tree, as the
// key listener, the top bar's button and the task drawer all need it.
import { useSyncExternalStore } from "react";

export type Overlay = "commandBar" | "shortcutList";

let open: Overlay | null = null;
const listeners = new Set<() => void>();

export const getOverlay = () => open;

export function setOverlay(next: Overlay | null) {
  open = next;
  listeners.forEach((listener) => listener());
}

export function useOverlay(): Overlay | null {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, getOverlay);
}
