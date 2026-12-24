// Which tasks the "Send to agent" window is open for. Kept outside the task's panel and row, so the
// window (and what's typed in it) stays while you look at other tasks or pages.
import { useSyncExternalStore } from "react";

let taskIds: number[] | null = null;
const listeners = new Set<() => void>();

const get = () => taskIds;

export function setSendTasks(next: number[] | null) {
  taskIds = next;
  listeners.forEach((listener) => listener());
}

export function useSendTasks(): number[] | null {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, get);
}

/** The window's element. The task drawer, which stops the page scrolling, lets it scroll. */
export const sendWindowRef: { current: HTMLDivElement | null } = { current: null };

/** The window on the page, for what should leave Escape to it. */
export const SEND_WINDOW = "[data-send-window]";
