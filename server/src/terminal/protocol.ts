import type { Socket } from "node:net";
import type { TerminalSessionInfo } from "@workhub/shared";

// What the server and the terminal host (host.ts) say to each other over the host's socket: one
// JSON message per line.

/** How a terminal starts: the shell, where, and what to type into it first. */
export interface StartOptions {
  sessionId: string;
  chatId: string | null;
  shell: string;
  args: string[];
  cwd: string;
  /** The extra folders claude gets, already in `command`. Kept to show them. */
  addDirs: string[];
  env: Record<string, string>;
  /** Typed into the shell once it's up, e.g. "claude --resume 3f2c…". Empty: nothing. */
  command: string;
  /**
   * Text typed into what `command` starts, without Enter, once it has drawn itself (its output
   * goes quiet): a draft for you to read, change and send. Empty: none.
   */
  draft?: string;
  cols: number;
  rows: number;
}

/** Server to host. "hello" comes first and carries the secret from the token file. */
export type ToHost =
  | { type: "hello"; token: string }
  | { type: "start"; options: StartOptions }
  | { type: "input"; sessionId: string; data: string }
  | { type: "resize"; sessionId: string; cols: number; rows: number }
  | { type: "close"; sessionId: string };

export interface HostSession extends TerminalSessionInfo {
  output: string;
}

/** Host to server. "state" answers "hello" with everything the host has. */
export type FromHost =
  | { type: "state"; sessions: HostSession[] }
  | { type: "started"; session: TerminalSessionInfo }
  | { type: "output"; sessionId: string; data: string }
  | { type: "exited"; sessionId: string; exitCode: number | null }
  | { type: "closed"; sessionId: string }
  | { type: "error"; sessionId: string | null; message: string };

/** How much of a terminal's output is kept to show again after a page reload, in characters. */
export const KEPT_OUTPUT = 400_000;

/** Appends output, keeping only the last KEPT_OUTPUT characters. */
export function keepOutput(kept: string, data: string): string {
  const all = kept + data;
  return all.length > KEPT_OUTPUT ? all.slice(all.length - KEPT_OUTPUT) : all;
}

export function send(socket: Socket, message: ToHost | FromHost): void {
  if (!socket.destroyed) socket.write(`${JSON.stringify(message)}\n`);
}

/** Calls onMessage for each line the socket receives. Lines that aren't JSON close it. */
export function readMessages<T>(socket: Socket, onMessage: (message: T) => void): void {
  let pending = "";
  socket.setEncoding("utf8");
  socket.on("data", (chunk: string) => {
    pending += chunk;
    let end: number;
    while ((end = pending.indexOf("\n")) >= 0) {
      const line = pending.slice(0, end);
      pending = pending.slice(end + 1);
      if (!line) continue;
      let message: T;
      try {
        message = JSON.parse(line) as T;
      } catch {
        socket.destroy();
        return;
      }
      onMessage(message);
    }
    // A single message never gets this big; something is wrong with whoever is sending.
    if (pending.length > 10_000_000) socket.destroy();
  });
}
