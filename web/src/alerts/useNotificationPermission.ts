import { useSyncExternalStore } from "react";

/** Whether this browser can show notifications for the app, and whether you allowed it. */
export type NotificationState = "unsupported" | "default" | "granted" | "denied";

const supported = () => typeof window !== "undefined" && "Notification" in window;

function readState(): NotificationState {
  return supported() ? Notification.permission : "unsupported";
}

// The permission lives in the browser, outside React. useSyncExternalStore lets every component
// that shows it re-render when it changes: after you answer the browser's question, or when you
// come back to the tab after changing it in the browser's site settings.
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("focus", listener);
  document.addEventListener("visibilitychange", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("focus", listener);
    document.removeEventListener("visibilitychange", listener);
  };
}

export function useNotificationPermission() {
  const state = useSyncExternalStore(subscribe, readState);

  /** Shows the browser's "Allow notifications?" question. It must follow a click. */
  async function request() {
    if (!supported()) return;
    await Notification.requestPermission();
    listeners.forEach((listener) => listener());
  }

  return { state, request };
}
