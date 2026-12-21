import type { OpenOptions } from "./useTerminals";

// Asking the terminal to open something from elsewhere in the app, such as "Send to agent" on a
// task. The terminal window belongs to the top bar's button (TerminalButton), or to the terminal's
// own window (TerminalPage); the request finds whichever one is there and opens the terminal.

export interface TerminalRequest {
  /** Tells one request from the next, so a window acts on each only once. */
  id: string;
  options: OpenOptions;
}

const EVENT = "workhub:terminal-request";

/** Opens the terminal window and starts a chat in it, as `options` say. */
export function requestTerminal(options: OpenOptions): void {
  const request: TerminalRequest = { id: crypto.randomUUID(), options };
  window.dispatchEvent(new CustomEvent<TerminalRequest>(EVENT, { detail: request }));
}

/** Calls `handler` for each request made in this page. Returns a function that stops listening. */
export function onTerminalRequest(handler: (request: TerminalRequest) => void): () => void {
  const listener = (event: Event) => handler((event as CustomEvent<TerminalRequest>).detail);
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}
