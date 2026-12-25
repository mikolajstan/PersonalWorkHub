// The terminal in a window of its own (the /terminal page, opened as a popup), which can go
// anywhere, such as another screen. The app's tabs and that window tell each other what they do
// over a BroadcastChannel, which every page of this app on this browser shares, so it still works
// after either one reloads.

import type { TerminalRequest } from "./terminalRequest";

/** The popup's window name: opening it again finds the one already open. */
const WINDOW_NAME = "workhub-terminal";
const CHANNEL_NAME = "workhub-terminal";

export const POPOUT_PATH = "/terminal";

export type PopoutMessage =
  /** From the popup, when it opens, when its count of running terminals changes, and on "ask". */
  | { type: "open"; running: number }
  /** From the popup, when it closes or reloads. */
  | { type: "gone" }
  /** From the popup: put the terminal back into the app. */
  | { type: "dock" }
  /** From an app tab, when it loads: is a popup open? */
  | { type: "ask" }
  /** From an app tab: is a popup there to take something? Each one that is answers "ready". */
  | { type: "offer"; offerId: string }
  | { type: "ready"; offerId: string; pageId: string }
  /**
   * From an app tab to one popup, the first that answered: open this, e.g. a task sent to an
   * agent. Only one gets it, as two would start it twice.
   */
  | { type: "request"; pageId: string; request: TerminalRequest };

export function popoutChannel(onMessage: (message: PopoutMessage) => void) {
  const channel = new BroadcastChannel(CHANNEL_NAME);
  channel.onmessage = (event: MessageEvent<PopoutMessage>) => onMessage(event.data);
  return {
    post: (message: PopoutMessage) => channel.postMessage(message),
    close: () => channel.close(),
  };
}

/** Where on the screen the popup opens, in the page's coordinates (the in-app window's place). */
export interface PopoutPlace {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The popup this page opened or found, to bring to the front without opening another. */
let opened: Window | null = null;

/**
 * Brings the popup to the front, when this page has hold of it. It never opens a window: asking
 * for one by name opens a new tab in some browsers and app wrappers, when they don't find it.
 */
export function raisePopout(): boolean {
  if (!opened || opened.closed) return false;
  opened.focus();
  return true;
}

/**
 * For a popup known to be open: brings it to the front, finding it by name if this page doesn't
 * have hold of it (after a reload, say). Returns false when it can't be reached from here; the
 * empty window the search made is closed again.
 */
export function findPopout(): boolean {
  if (raisePopout()) return true;
  const found = window.open("", WINDOW_NAME, "popup,width=980,height=580");
  if (!found) return false;
  if (isBlank(found)) {
    found.close();
    return false;
  }
  opened = found;
  found.focus();
  return true;
}

/** A window that was just made, with nothing loaded in it. */
function isBlank(popup: Window): boolean {
  try {
    return popup.location.href === "about:blank";
  } catch {
    return false; // A page that can't be read isn't a new one.
  }
}

/**
 * Opens the terminal's own window, or brings it to the front if it's open already. Returns false
 * when the browser blocked it.
 */
export function openPopout(place?: PopoutPlace): boolean {
  const w = Math.round(place?.w ?? 980);
  const h = Math.round(place?.h ?? 580);
  // The page's top left corner on the screen: the window's, below its tabs and address bar.
  const left = Math.round(window.screenX + (place?.x ?? window.innerWidth - w - 16));
  const top = Math.round(
    window.screenY + (window.outerHeight - window.innerHeight) + (place?.y ?? 64),
  );
  // An empty address finds the open window without loading it again; a new one starts blank.
  const popup = window.open(
    "",
    WINDOW_NAME,
    `popup,width=${w},height=${h},left=${left},top=${top}`,
  );
  if (!popup) return false;
  try {
    if (popup.location.href === "about:blank") popup.location.replace(POPOUT_PATH);
  } catch {
    // Not this app's page (it can't be read): load the terminal in it.
    popup.location.replace(POPOUT_PATH);
  }
  opened = popup;
  popup.focus();
  return true;
}
