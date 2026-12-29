import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import net from "node:net";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  type AgentEffort,
  type AgentModel,
  TERMINAL_MAX_SESSIONS,
  TerminalClientMessageSchema,
  type TerminalClientMessage,
  type TerminalServerMessage,
  type TerminalSessionInfo,
  type TerminalStatus,
} from "@workhub/shared";
import type { WebSocket } from "ws";
import type { TerminalConfig } from "../config";
import type { AgentTask } from "../services/agent-chats";
import { log, logWarn } from "../lib/log";
import {
  keepOutput,
  readMessages,
  send,
  type FromHost,
  type HostSession,
  type StartOptions,
} from "./protocol";
import { agentPrompt, batchPrompt } from "./agent-prompt";
import { resolveFolder, shellArg } from "./folders";
import { writeMcpConfig } from "./mcp-config";
import { trustFolders } from "./trust";
import { loadPty } from "./pty";

// The server's side of the terminals: it starts the terminal host (host.ts) when the first
// terminal opens, keeps a copy of what each terminal shows, and passes messages between the host
// and the open pages (over WebSockets, see socket.ts).

/** What the terminal needs from the app's data to send a task to an agent. */
export interface AgentTaskSource {
  /** The task, or null when there is none. */
  find(taskId: number): AgentTask | null;
  /** Keeps the claude chat the task was sent to, so sending it again resumes it. */
  remember(
    taskId: number,
    chat: { chatId: string; folder: string; effort: AgentEffort | null },
  ): void;
  /** The effort a task's chat was started with, or null: claude's default, or no task's chat. */
  effortOf(chatId: string): AgentEffort | null;
}

export interface TerminalManagerOptions {
  config: TerminalConfig;
  /** The API's address, given to the terminals as WORKHUB_API_URL. */
  apiUrl: string;
  /** "dev" or "live", given to the terminals as WORKHUB_DATABASE. */
  database: string;
  /** The MCP server's address, for claude in the terminals. */
  mcpUrl: string;
}

interface Opening {
  /** Who asked for it, to tell them when it's there. */
  clients: Set<WebSocket>;
  /** The tasks it was asked for with. */
  taskIds: number[];
  chatId: string | null;
  /** The effort it runs at; null: claude's default. */
  effort: AgentEffort | null;
}

/** The variable a new chat's typed prompt is given to the shell in. */
const PROMPT_ENV = "WORKHUB_PROMPT";

const HOST_SCRIPT = fileURLToPath(new URL("./host.ts", import.meta.url));

export class TerminalManager {
  private host: net.Socket | null = null;
  private connecting: Promise<net.Socket | null> | null = null;
  private readonly sessions = new Map<string, HostSession>();
  private readonly clients = new Set<WebSocket>();
  /** The terminals asked for that aren't there yet, by their session id. */
  private readonly opening = new Map<string, Opening>();
  private changedTimer: NodeJS.Timeout | undefined;
  private tasks: AgentTaskSource | null = null;
  private mcpEnabled: () => boolean = () => false;

  constructor(private readonly options: TerminalManagerOptions) {}

  /** Where "Send to agent" finds tasks. The app sets it once its database is open. */
  setTaskSource(source: AgentTaskSource): void {
    this.tasks = source;
  }

  /** Whether new chats get the MCP server, asked each time. The app sets it from Settings. */
  setMcpEnabled(isEnabled: () => boolean): void {
    this.mcpEnabled = isEnabled;
  }

  /** Whether the command is claude, so terminals can start and resume claude chats. */
  get runsClaude(): boolean {
    const program = this.options.config.command.trim().split(/\s+/)[0] ?? "";
    return /(^|[\\/])claude(\.exe|\.cmd)?$/i.test(program);
  }

  status(enabled: boolean): TerminalStatus {
    const { error } = loadPty();
    return {
      enabled,
      available: error === null,
      unavailableReason: error,
      running: [...this.sessions.values()].filter((session) => session.running).length,
      // The real path, like the terminals' own folders, so the page can tell them apart.
      folder:
        resolveFolder(undefined, this.options.config.folder).folder ?? this.options.config.folder,
      command: this.options.config.command,
      chats: this.runsClaude,
    };
  }

  /** At server start: picks up the terminals that stayed open while the server restarted. */
  async reconnect(): Promise<void> {
    await this.connect(false);
  }

  /** A page opened the WebSocket: send it the terminals, then handle what it sends. */
  async attach(client: WebSocket): Promise<void> {
    this.clients.add(client);
    client.on("close", () => this.clients.delete(client));
    client.on("message", (raw) => {
      let message: TerminalClientMessage;
      try {
        message = TerminalClientMessageSchema.parse(JSON.parse(String(raw)));
      } catch {
        return this.tell(client, {
          type: "error",
          message: "The terminal got a message it can't read.",
        });
      }
      void this.handle(client, message);
    });
    await this.connect(false);
    this.tell(client, { type: "sessions", sessions: this.list() });
    for (const session of this.sessions.values()) {
      this.tell(client, { type: "snapshot", sessionId: session.id, output: session.output });
    }
  }

  /** Something other than the app changed data through the API: open pages reload theirs. */
  dataChanged(): void {
    if (this.clients.size === 0 || this.changedTimer) return;
    this.changedTimer = setTimeout(() => {
      this.changedTimer = undefined;
      this.broadcast({ type: "changed" });
    }, 300);
  }

  /** The module was switched off: every terminal closes, and the pages connected are let go. */
  closeAll(): void {
    if (this.host) {
      for (const id of this.sessions.keys()) send(this.host, { type: "close", sessionId: id });
    }
    for (const client of this.clients)
      client.close(1008, "The terminal is switched off in Settings.");
  }

  /**
   * The server is stopping. The pages are told to reconnect later, and the host keeps the
   * terminals open for the next server (a restart) or ends with the app (Ctrl+C reaches it too).
   */
  close(): void {
    clearTimeout(this.changedTimer);
    for (const client of this.clients) client.close(1012, "The server is restarting");
    this.host?.end();
  }

  private async handle(client: WebSocket, message: TerminalClientMessage): Promise<void> {
    if (message.type === "open") return this.open(client, message);
    const session = this.sessions.get(message.sessionId);
    if (!session || !this.host) return;
    if (message.type === "close")
      log("terminal", `Closed${session.chatId ? ` chat ${session.chatId}` : ""}`);
    send(this.host, message);
  }

  private async open(
    client: WebSocket,
    {
      cols,
      rows,
      resume,
      folder,
      addDirs = [],
      model,
      effort,
      prompt,
      trust,
      taskId,
      newChat,
      plan,
      tasks: batch,
      sharedInstructions = false,
    }: Extract<TerminalClientMessage, { type: "open" }>,
  ): Promise<void> {
    const fail = (message: string) => this.tell(client, { type: "error", message });
    const { error } = loadPty();
    if (error) return fail(error);

    // Sending a task to an agent: where it starts and which chat it continues come from the task.
    const tasks: AgentTask[] = [];
    const ids = batch?.map((each) => each.id) ?? (taskId === undefined ? [] : [taskId]);
    if (ids.length > 0 && !this.runsClaude) {
      return fail("Send to agent needs the terminal to run claude.");
    }
    for (const id of ids) {
      const found = this.tasks?.find(id) ?? null;
      if (!found) return fail(`Task #${id} doesn't exist.`);
      if (!found.agentAllowed) {
        return fail(`Task #${id} isn't marked "An agent can do this". Mark it first.`);
      }
      tasks.push(found);
    }
    // A chat that's still starting isn't known to the task yet, so asking again (a second page
    // taking the same request, a double send) would start a second one: it waits for the first.
    const starting = [...this.opening.values()].find(
      (each) => each.taskIds.some((id) => ids.includes(id)) || (!!resume && each.chatId === resume),
    );
    if (starting) {
      if (ids.every((id) => starting.taskIds.includes(id))) {
        starting.clients.add(client);
        return;
      }
      return fail("A chat for one of these tasks is still starting. Send them again in a moment.");
    }
    const task = batch ? null : (tasks[0] ?? null);
    if (batch) {
      // Several tasks: a new chat, which reaches the work folder of each.
      const workFolders = tasks.flatMap((each) => each.workFolder ?? []);
      resume = undefined;
      folder ??= workFolders[0];
      addDirs = [...addDirs, ...workFolders];
    } else if (task) {
      const earlier = newChat ? null : task.chat;
      resume = earlier?.chatId;
      folder = earlier?.folder ?? folder ?? task.workFolder ?? undefined;
    }

    const cwd = resolveFolder(folder, this.options.config.folder);
    if (cwd.error !== null) return fail(cwd.error);
    const extra: string[] = [];
    for (const dir of addDirs) {
      const resolved = resolveFolder(dir, cwd.folder);
      if (resolved.error !== null) return fail(resolved.error);
      if (resolved.folder !== cwd.folder && !extra.includes(resolved.folder))
        extra.push(resolved.folder);
    }
    // A chat that's open already isn't opened twice: the page switches to it. If its terminal
    // ended, that one is closed and the chat resumes in a new one.
    const same = resume ? [...this.sessions.values()].filter((s) => s.chatId === resume) : [];
    const running = same.find((session) => session.running);
    if (running) {
      this.tell(client, { type: "opened", sessionId: running.id });
      // The task's chat is still running: its agent isn't sent the prompt again.
      if (task) {
        fail(
          `The chat for task #${task.id} is open already, so this switches to it. Tell the agent there, or close the chat and send the task again.`,
        );
      }
      return;
    }
    for (const ended of same)
      if (this.host) send(this.host, { type: "close", sessionId: ended.id });
    if (this.sessions.size >= TERMINAL_MAX_SESSIONS) {
      return fail(
        `${TERMINAL_MAX_SESSIONS} terminals are open, the most at once. Close one first.`,
      );
    }

    if (trust && this.runsClaude) {
      const problem = trustFolders([cwd.folder, ...extra]);
      if (problem) logWarn("terminal", problem);
    }

    // claude forgets a chat's effort when it ends, so a task's chat is resumed at the one it was
    // started with, wherever in the app it's resumed from.
    const chatEffort = (resume ? this.tasks?.effortOf(resume) : effort) ?? null;
    const options = this.startOptions({
      cols,
      rows,
      resume,
      cwd: cwd.folder,
      addDirs: extra,
      ...(model ? { model } : {}),
      ...(chatEffort ? { effort: chatEffort } : {}),
      // What you typed for a new chat; a task's chat gets its own first message.
      ...(prompt && !resume && ids.length === 0 ? { prompt } : {}),
      ...(batch
        ? {
            first: (tools: boolean) =>
              batchPrompt({
                tasks: batch.map((each) => ({ id: each.id, plan: each.plan === true })),
                sharedInstructions,
                tools,
              }),
          }
        : task
          ? {
              first: (tools: boolean) =>
                agentPrompt({
                  taskId: task.id,
                  resumed: resume !== undefined,
                  plan: plan === true,
                  tools,
                }),
            }
          : {}),
    });
    // Noted before anything is awaited, so a second request arriving meanwhile finds it.
    this.opening.set(options.sessionId, {
      clients: new Set([client]),
      taskIds: ids,
      chatId: options.chatId,
      effort: chatEffort,
    });
    const host = await this.connect(true);
    if (!host) {
      return this.failOpening(
        options.sessionId,
        "The terminal couldn't start. The server log says why.",
      );
    }
    send(host, { type: "start", options });
  }

  private startOptions({
    cols,
    rows,
    resume,
    cwd,
    addDirs,
    model,
    effort,
    prompt,
    first: firstMessage,
  }: {
    cols: number;
    rows: number;
    resume?: string;
    cwd: string;
    addDirs: string[];
    /** The model a new chat starts with; a resumed chat keeps the one it was last run with. */
    model?: AgentModel;
    /** How much claude thinks, for a new chat and a resumed one. */
    effort?: AgentEffort;
    /** What you typed for a new chat: claude gets it as its first message. */
    prompt?: string;
    /** Tasks sent to an agent: what it is asked first, with the Work Hub tools or without. */
    first?: (tools: boolean) => string;
  }): StartOptions {
    const { command } = this.options.config;
    const windows = process.platform === "win32";
    // claude gets the chat's id: a new one, or the one to resume. That's how the list of chats
    // knows which ones are open. The extra folders are for new chats.
    const chatId = this.runsClaude ? (resume ?? randomUUID()) : null;
    const extra =
      addDirs.map((dir) => ` --add-dir ${shellArg(dir, windows)}`).join("") +
      (model ? ` --model ${model}` : "") +
      (effort ? ` --effort ${effort}` : "");
    // The chat gets the app's MCP server, a new chat and a resumed one alike. --mcp-config, like
    // --add-dir, takes every word after it, so it goes last: nothing but another option may follow.
    // A server given this way wins over one of the same name in your own claude settings (checked
    // with claude 2.1.355). So a chat in the dev app's terminal talks to the dev copy even when you
    // connected claude to the live app under that name, which is why both can be called work-hub.
    // That's also why the dev app gives it while switched off (the dev server answers that it's
    // off), and lets claude load no server at all when the file can't be written: otherwise a dev
    // chat could reach the live data.
    const enabled = this.mcpEnabled();
    const dev = this.options.database === "dev";
    const mcpFile =
      chatId && (enabled || dev)
        ? writeMcpConfig(this.options.config.mcpConfigPath, this.options.mcpUrl)
        : null;
    const mcp = mcpFile
      ? ` --mcp-config ${shellArg(mcpFile, windows)}`
      : chatId && dev
        ? " --strict-mcp-config"
        : "";
    // A task's first message is given to claude as it starts, as its first argument. It comes before
    // the options: --add-dir takes every word after it as a folder, the message included.
    const first = firstMessage?.(enabled && mcpFile !== null) ?? "";
    // What you typed can have several lines and any character, which the shell's line editor would
    // act on (Tab completes), so it goes in a variable and the command only names it. A message
    // starting with "-" would be read as an option, hence the space.
    const typedPrompt = chatId && prompt ? prompt.replace(/^-/, " -") : "";
    const given = typedPrompt
      ? ` "$${windows ? "env:" : ""}${PROMPT_ENV}"`
      : first && chatId
        ? ` ${shellArg(first, windows)}`
        : "";
    const typed = !chatId
      ? command
      : resume
        ? `${command} --resume ${resume}${given}${extra}${mcp}`
        : `${command} --session-id ${chatId}${given}${extra}${mcp}`;
    return {
      sessionId: randomUUID(),
      chatId,
      shell: windows ? "powershell.exe" : process.env.SHELL || "/bin/bash",
      // A login shell, like a new window of a terminal app, so your PATH and settings apply.
      args: windows ? ["-NoLogo"] : ["-l"],
      cwd,
      addDirs: chatId ? addDirs : [],
      env: { ...this.terminalEnv(), ...(typedPrompt ? { [PROMPT_ENV]: typedPrompt } : {}) },
      command: typed,
      cols,
      rows,
    };
  }

  /** The server's environment, minus what only made sense for the server itself. */
  private terminalEnv(): Record<string, string> {
    const env: Record<string, string> = {};
    for (const [key, value] of Object.entries(process.env)) {
      if (value === undefined || SERVER_ONLY_ENV.test(key)) continue;
      env[key] = value;
    }
    return {
      ...env,
      TERM: "xterm-256color",
      COLORTERM: "truecolor",
      // How claude in the terminal reaches this app (see CLAUDE.md).
      WORKHUB_API_URL: this.options.apiUrl,
      WORKHUB_DATABASE: this.options.database,
    };
  }

  private list(): TerminalSessionInfo[] {
    return [...this.sessions.values()].map(({ output: _output, ...info }) => info);
  }

  private tell(client: WebSocket, message: TerminalServerMessage): void {
    if (client.readyState === client.OPEN) client.send(JSON.stringify(message));
  }

  private broadcast(message: TerminalServerMessage): void {
    for (const client of this.clients) this.tell(client, message);
  }

  private fromHost(message: FromHost): void {
    switch (message.type) {
      case "state":
        return;
      case "started": {
        const session = this.withFolder(message.session);
        this.sessions.set(session.id, { ...session, output: "" });
        const opening = this.opening.get(session.id);
        const taskIds = opening?.taskIds ?? [];
        log(
          "terminal",
          `Opened in ${session.folder}${session.chatId ? `, claude chat ${session.chatId}` : ""}${taskIds.length === 0 ? "" : ` for ${taskIds.length === 1 ? "task" : "tasks"} ${taskIds.map((id) => `#${id}`).join(", ")}`}`,
        );
        // The task keeps its chat, so sending it again resumes it; the open pages show it.
        if (taskIds.length > 0 && session.chatId) {
          const { chatId, folder } = session;
          const effort = opening?.effort ?? null;
          for (const id of taskIds) this.tasks?.remember(id, { chatId, folder, effort });
          this.dataChanged();
        }
        this.broadcast({ type: "sessions", sessions: this.list() });
        this.broadcast({ type: "snapshot", sessionId: session.id, output: "" });
        this.opening.delete(session.id);
        for (const client of opening?.clients ?? [])
          this.tell(client, { type: "opened", sessionId: session.id });
        return;
      }
      case "output": {
        const session = this.sessions.get(message.sessionId);
        if (session) session.output = keepOutput(session.output, message.data);
        return this.broadcast(message);
      }
      case "exited": {
        const session = this.sessions.get(message.sessionId);
        if (!session) return;
        session.running = false;
        session.exitCode = message.exitCode;
        return this.broadcast({ type: "sessions", sessions: this.list() });
      }
      case "closed":
        this.sessions.delete(message.sessionId);
        return this.broadcast({ type: "sessions", sessions: this.list() });
      case "error": {
        logWarn("terminal", message.message);
        if (message.sessionId && this.opening.has(message.sessionId)) {
          return this.failOpening(message.sessionId, message.message);
        }
        return this.broadcast({ type: "error", message: message.message });
      }
    }
  }

  /** A terminal that was asked for won't open: tells those who asked, and lets them ask again. */
  private failOpening(sessionId: string, message: string): void {
    const clients = this.opening.get(sessionId)?.clients ?? [];
    this.opening.delete(sessionId);
    for (const client of clients) this.tell(client, { type: "error", message });
  }

  /** The connection to the host, once there is one. With `start`, starts the host if needed. */
  private connect(start: boolean): Promise<net.Socket | null> {
    if (this.host) return Promise.resolve(this.host);
    this.connecting ??= this.connectOrStart(start).finally(() => {
      this.connecting = null;
    });
    return this.connecting;
  }

  private async connectOrStart(start: boolean): Promise<net.Socket | null> {
    const first = await this.tryConnect();
    if (first !== "no host") return first;
    if (!start) return null;
    try {
      await this.startHost();
    } catch (error) {
      logWarn("terminal", error instanceof Error ? error.message : String(error));
      return null;
    }
    const second = await this.tryConnect();
    return second === "no host" ? null : second;
  }

  /** Connects to a running host and loads what it has. */
  private tryConnect(): Promise<net.Socket | null | "no host"> {
    const { socketPath, tokenPath } = this.options.config;
    if (!existsSync(tokenPath)) return Promise.resolve("no host");
    const token = readFileSync(tokenPath, "utf8").trim();

    return new Promise((resolve) => {
      const socket = net.connect(socketPath);
      let ready = false;
      const timer = setTimeout(() => socket.destroy(), 5000);
      socket.on("connect", () => send(socket, { type: "hello", token }));
      socket.on("error", (error: NodeJS.ErrnoException) => {
        if (!ready && ["ENOENT", "ECONNREFUSED"].includes(error.code ?? "")) {
          clearTimeout(timer);
          resolve("no host");
        }
      });
      socket.on("close", () => {
        clearTimeout(timer);
        if (!ready) {
          logWarn(
            "terminal",
            "A terminal host is running but didn't let this server in. Stop the app (Ctrl+C) and start it again.",
          );
          return resolve(null);
        }
        this.hostGone(socket);
      });
      readMessages<FromHost>(socket, (message) => {
        if (!ready) {
          if (message.type !== "state") return;
          ready = true;
          clearTimeout(timer);
          this.host = socket;
          this.sessions.clear();
          for (const session of message.sessions)
            this.sessions.set(session.id, this.withFolder(session));
          if (message.sessions.length > 0) {
            log("terminal", `${message.sessions.length} terminal(s) still open from before`);
          }
          return resolve(socket);
        }
        this.fromHost(message);
      });
    });
  }

  /** A host started by an earlier version of the app doesn't say a terminal's folders. */
  private withFolder<T extends TerminalSessionInfo>(session: T): T {
    return {
      ...session,
      folder: session.folder ?? this.options.config.folder,
      addDirs: session.addDirs ?? [],
    };
  }

  private hostGone(socket: net.Socket): void {
    if (this.host !== socket) return;
    this.host = null;
    for (const id of this.opening.keys()) this.failOpening(id, "The terminals stopped.");
    if (this.sessions.size === 0) return;
    this.sessions.clear();
    this.broadcast({ type: "sessions", sessions: [] });
    this.broadcast({ type: "error", message: "The terminals stopped." });
  }

  /** Starts the host process and waits until it listens. */
  private startHost(): Promise<void> {
    const { socketPath, tokenPath } = this.options.config;
    const token = randomBytes(32).toString("hex");
    writeFileSync(tokenPath, token, { mode: 0o600 });
    const tsx = pathToFileURL(createRequire(import.meta.url).resolve("tsx")).href;
    const child = spawn(process.execPath, ["--import", tsx, HOST_SCRIPT], {
      cwd: path.dirname(HOST_SCRIPT),
      env: {
        ...process.env,
        WORKHUB_TERMINAL_SOCKET: socketPath,
        WORKHUB_TERMINAL_TOKEN_FILE: tokenPath,
        WORKHUB_TERMINAL_TOKEN: token,
      },
      // Not detached: the host stays in the app's process group, so Ctrl+C ends it with the app.
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });

    return new Promise((resolve, reject) => {
      let errors = "";
      const timer = setTimeout(
        () => finish(new Error("The terminal host didn't start in time.")),
        15_000,
      );
      const finish = (error?: Error) => {
        clearTimeout(timer);
        child.stdout.destroy();
        child.stderr.destroy();
        child.unref();
        if (error) reject(error);
        else resolve();
      };
      child.stderr.setEncoding("utf8").on("data", (chunk: string) => (errors += chunk));
      child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
        if (chunk.includes("ready")) finish();
      });
      child.on("error", (error) => finish(error));
      child.on("exit", (code) => {
        // 0: another host was in charge already, and the next connection reaches it.
        if (code === 0) finish();
        else finish(new Error(`The terminal host stopped (${code}): ${errors.trim().slice(-500)}`));
      });
    });
  }
}

/**
 * Environment variables of the server that would confuse the programs in a terminal: npm's (the
 * server runs under npm), the outer terminal app's (claude would think it runs in iTerm, say),
 * claude's own when the app was started from claude, and the host's secret.
 */
const SERVER_ONLY_ENV =
  /^(npm_.*|INIT_CWD|TERM|COLORTERM|TERM_PROGRAM.*|TERM_SESSION_ID|LC_TERMINAL.*|ITERM_.*|VSCODE_.*|WT_SESSION|WT_PROFILE_ID|KITTY_.*|TMUX.*|STY|CLAUDECODE|CLAUDE_CODE_ENTRYPOINT|CLAUDE_CODE_SSE_PORT|WORKHUB_TERMINAL_.*)$/;
