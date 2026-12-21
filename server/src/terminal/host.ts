// The terminal host: a small process of its own that runs the app's terminals.
//
// Why a separate process: `npm run dev` restarts the server whenever server code changes, and
// claude in a terminal often changes exactly that code. If the terminals lived in the server, each
// restart would end them, claude included. The host keeps running instead, and the restarted
// server connects to it again (manager.ts). It stops with the app: Ctrl+C reaches it too, and it
// ends by itself if no server has connected for half an hour.
//
// It listens on a socket file (a named pipe on Windows) that only you can open, and only answers
// a server that knows the secret in the token file.
import { chmodSync, existsSync, rmSync, statSync } from "node:fs";
import net from "node:net";
import type { TerminalSessionInfo } from "@workhub/shared";
import {
  keepOutput,
  readMessages,
  send,
  type FromHost,
  type HostSession,
  type StartOptions,
  type ToHost,
} from "./protocol";
import { loadPty, type Pty } from "./pty";

const socketPath = process.env.WORKHUB_TERMINAL_SOCKET ?? "";
const tokenPath = process.env.WORKHUB_TERMINAL_TOKEN_FILE ?? "";
const token = process.env.WORKHUB_TERMINAL_TOKEN ?? "";
delete process.env.WORKHUB_TERMINAL_TOKEN;
/** How long the host waits for a server before it ends, closing its terminals. */
const IDLE_MS = Number(process.env.WORKHUB_TERMINAL_IDLE_MS) || 30 * 60_000;

if (!socketPath || !token) {
  console.error("The terminal host is started by the server, not on its own.");
  process.exit(1);
}
// Nobody may be reading what the host prints once the server that started it is gone.
process.stdout.on("error", () => {});
process.stderr.on("error", () => {});

interface Session extends HostSession {
  pty: Pty | null;
}

const sessions = new Map<string, Session>();
const servers = new Set<net.Socket>();
let idleTimer: NodeJS.Timeout | undefined;

const info = (session: Session): TerminalSessionInfo => ({
  id: session.id,
  chatId: session.chatId,
  folder: session.folder,
  addDirs: session.addDirs,
  running: session.running,
  exitCode: session.exitCode,
  startedAt: session.startedAt,
});

function broadcast(message: FromHost): void {
  for (const server of servers) send(server, message);
}

/** How long a started command's output stays quiet before a draft is typed into it, in ms. */
const DRAFT_QUIET_MS = 1500;
/** How much it prints first: more than the command's own echo, so it has really started. */
const DRAFT_MIN_OUTPUT = 300;
/** Typed anyway after this long without a sign that it started. */
const DRAFT_GIVE_UP_MS = 15_000;

function start(options: StartOptions): void {
  if (sessions.has(options.sessionId)) return;
  const fail = (message: string) =>
    broadcast({ type: "error", sessionId: options.sessionId, message });
  const { pty, error } = loadPty();
  if (!pty) return fail(error);
  if (!existsSync(options.cwd) || !statSync(options.cwd).isDirectory()) {
    return fail(`The folder ${options.cwd} doesn't exist.`);
  }

  let proc: Pty;
  try {
    proc = pty.spawn(options.shell, options.args, {
      name: "xterm-256color",
      cols: options.cols,
      rows: options.rows,
      cwd: options.cwd,
      env: options.env,
    });
  } catch (spawnError) {
    const reason = spawnError instanceof Error ? spawnError.message : String(spawnError);
    return fail(`The shell ${options.shell} couldn't start: ${reason}`);
  }

  const session: Session = {
    id: options.sessionId,
    chatId: options.chatId,
    folder: options.cwd,
    addDirs: options.addDirs,
    running: true,
    exitCode: null,
    startedAt: new Date().toISOString(),
    output: "",
    pty: proc,
  };
  sessions.set(session.id, session);
  broadcast({ type: "started", session: info(session) });

  // A draft is typed once what the command started has drawn itself: it printed more than the
  // command's own echo, and then went quiet. Without Enter, so it waits for you.
  let draft = options.command ? (options.draft ?? "") : "";
  let drawn = 0;
  let quiet: NodeJS.Timeout | undefined;
  const typeDraft = () => {
    clearTimeout(quiet);
    if (!draft || !session.running) return;
    proc.write(draft);
    draft = "";
  };

  // The command is typed into the shell, as if you typed it, so that when it ends you're left in
  // the shell. It's typed once the shell has printed something (usually its prompt).
  let typed = !options.command;
  const typeCommand = () => {
    if (typed || !session.running) return;
    typed = true;
    proc.write(`${options.command}\r`);
    if (draft) quiet = setTimeout(typeDraft, DRAFT_GIVE_UP_MS);
  };
  setTimeout(typeCommand, 2000);

  proc.onData((data) => {
    session.output = keepOutput(session.output, data);
    broadcast({ type: "output", sessionId: session.id, data });
    if (!typed) setTimeout(typeCommand, 150);
    else if (draft) {
      drawn += data.length;
      clearTimeout(quiet);
      quiet = setTimeout(typeDraft, drawn > DRAFT_MIN_OUTPUT ? DRAFT_QUIET_MS : DRAFT_GIVE_UP_MS);
    }
  });
  proc.onExit(({ exitCode, signal }) => {
    session.running = false;
    session.pty = null;
    session.exitCode = signal ? null : exitCode;
    if (sessions.has(session.id)) {
      broadcast({ type: "exited", sessionId: session.id, exitCode: session.exitCode });
    }
  });
}

function close(sessionId: string): void {
  const session = sessions.get(sessionId);
  if (!session) return;
  sessions.delete(sessionId);
  try {
    session.pty?.kill();
  } catch {
    // It ended already.
  }
  broadcast({ type: "closed", sessionId });
}

function handle(message: ToHost): void {
  switch (message.type) {
    case "start":
      return start(message.options);
    case "input":
      return void sessions.get(message.sessionId)?.pty?.write(message.data);
    case "resize": {
      const pty = sessions.get(message.sessionId)?.pty;
      try {
        pty?.resize(message.cols, message.rows);
      } catch {
        // It ended a moment ago.
      }
      return;
    }
    case "close":
      return close(message.sessionId);
  }
}

function waitForServer(): void {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => shutDown(0), IDLE_MS);
}

function shutDown(code: number): never {
  // A copy of the ids, as close() takes each one out of the map.
  for (const id of Array.from(sessions.keys())) close(id);
  if (process.platform !== "win32") rmSync(socketPath, { force: true });
  rmSync(tokenPath, { force: true });
  process.exit(code);
}

const listener = net.createServer((socket) => {
  let trusted = false;
  socket.on("error", () => socket.destroy());
  socket.on("close", () => {
    servers.delete(socket);
    if (servers.size === 0) waitForServer();
  });
  readMessages<ToHost>(socket, (message) => {
    if (!trusted) {
      if (message.type !== "hello" || message.token !== token) return socket.destroy();
      trusted = true;
      servers.add(socket);
      clearTimeout(idleTimer);
      const all = [...sessions.values()].map((s) => ({ ...info(s), output: s.output }));
      return send(socket, { type: "state", sessions: all });
    }
    handle(message);
  });
});

function listen(): void {
  listener.listen(socketPath, () => {
    // Only you may open the socket file. (Named pipes on Windows have their own access rules,
    // and the host answers nothing before it gets the secret.)
    if (process.platform !== "win32") chmodSync(socketPath, 0o600);
    waitForServer();
    // The server waits for this line before it connects.
    process.stdout.write("ready\n");
  });
}

listener.on("error", (error: NodeJS.ErrnoException) => {
  if (error.code !== "EADDRINUSE") {
    console.error(`The terminal host couldn't listen on ${socketPath}: ${error.message}`);
    process.exit(1);
  }
  // A socket file is there already. If a host answers on it, that one is in charge; if not, the
  // file was left behind by a host that crashed, and is replaced.
  const probe = net.connect(socketPath);
  probe.on("connect", () => {
    probe.destroy();
    process.exit(0);
  });
  probe.on("error", () => {
    if (process.platform !== "win32") rmSync(socketPath, { force: true });
    listen();
  });
});

for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
  process.on(signal, () => shutDown(0));
}

listen();
