import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import type { IncomingMessage, Server } from "node:http";
import type { AddressInfo } from "node:net";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import WebSocket from "ws";
import { APP_CLIENT_HEADER, type TerminalServerMessage } from "@workhub/shared";
import { createApp, createTerminalManager } from "../src/app";
import { loadConfig } from "../src/config";
import { openDatabase } from "../src/db";
import { agentPrompt } from "../src/terminal/agent-prompt";
import { claudeChatsDir, listClaudeChats } from "../src/terminal/chats";
import { resolveFolder, shellArg } from "../src/terminal/folders";
import { attachTerminalSocket, checkTerminalRequest } from "../src/terminal/socket";
import { createTestApp } from "./helpers";

const cleanups: (() => void | Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

/** A temporary folder, as its real path (on macOS the temporary folder is a symbolic link). */
function tempDir(): string {
  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), "workhub-terminal-test-")));
  cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

describe("who may open the terminal", () => {
  const req = (headers: Record<string, string>, remoteAddress = "127.0.0.1") =>
    ({ headers, socket: { remoteAddress } }) as unknown as IncomingMessage;
  const allowed = { isEnabled: () => true, ports: [4310, 5310] };
  const page = { host: "localhost:4310", origin: "http://localhost:4310" };

  it("lets this app's own page on this computer in", () => {
    expect(checkTerminalRequest(req(page), allowed)).toBeNull();
    // Through Vite under npm run dev.
    const dev = { host: "localhost:5310", origin: "http://127.0.0.1:5310" };
    expect(checkTerminalRequest(req(dev, "::ffff:127.0.0.1"), allowed)).toBeNull();
  });

  it("refuses when the module is off", () => {
    const off = { ...allowed, isEnabled: () => false };
    expect(checkTerminalRequest(req(page), off)).toMatch(/switched off/);
  });

  it("refuses other computers, even when the server listens on the network", () => {
    expect(checkTerminalRequest(req(page, "192.168.1.20"), allowed)).toMatch(/computer/);
  });

  it("refuses other host names (DNS rebinding)", () => {
    const rebound = { host: "evil.example:4310", origin: "http://evil.example:4310" };
    expect(checkTerminalRequest(req(rebound), allowed)).toMatch(/localhost/);
  });

  it("refuses other web pages, and connections without an Origin", () => {
    for (const origin of [
      "http://evil.example",
      "http://localhost:3000",
      "https://localhost:4310",
      "null",
    ]) {
      expect(checkTerminalRequest(req({ ...page, origin }), allowed)).toMatch(/own page/);
    }
    expect(checkTerminalRequest(req({ host: page.host }), allowed)).toMatch(/own page/);
  });
});

describe("GET /api/terminal and the module switch", () => {
  it("is on at first, starting claude in the repository", async () => {
    const { app, config } = createTestApp();
    const res = await request(app).get("/api/terminal").expect(200);
    expect(res.body).toMatchObject({
      enabled: true,
      running: 0,
      folder: config.terminal.folder,
      command: "claude",
      chats: true,
    });
    expect(typeof res.body.available).toBe("boolean");
  });

  it("follows TERMINAL_FOLDER and TERMINAL_COMMAND", async () => {
    const folder = tempDir();
    const { app } = createTestApp({ TERMINAL_FOLDER: folder, TERMINAL_COMMAND: "" });
    const res = await request(app).get("/api/terminal").expect(200);
    expect(res.body).toMatchObject({ folder, command: "", chats: false });
  });

  it("switches off in Settings", async () => {
    const { app } = createTestApp();
    await request(app).patch("/api/settings").send({ terminalEnabled: false }).expect(200);
    expect((await request(app).get("/api/settings")).body.terminalEnabled).toBe(false);
    expect((await request(app).get("/api/terminal")).body.enabled).toBe(false);
    expect((await request(app).get("/api/terminal/chats")).body).toEqual({ items: [] });
  });
});

describe("the first message of a task sent to an agent", () => {
  const prompt = (mode: "plan" | "start" | "draft", resumed = false) =>
    agentPrompt({ taskId: 42, mode, resumed });

  it("names the task, where its instructions are, and how to load the guidelines", () => {
    const text = prompt("plan");
    expect(text).toContain("Work Hub task #42");
    expect(text).toContain('note labelled "Starting prompt"');
    expect(text).toContain("$WORKHUB_API_URL/tasks/42");
    expect(text).toContain("work-hub-task skill");
    expect(text).toContain("claude-agent (task #42)");
  });

  it("plans first and waits, or starts right away", () => {
    expect(prompt("plan")).toContain('note labelled "Plan"');
    expect(prompt("plan")).toContain("wait for my go");
    expect(prompt("draft")).toBe(prompt("plan"));
    expect(prompt("start")).toContain("Start right away");
    expect(prompt("start")).not.toContain("wait for my go");
  });

  it("goes on in a resumed chat, and says to read the task again", () => {
    expect(prompt("start", true)).toContain("Continue working on Work Hub task #42");
    expect(prompt("start", true)).toContain("without waiting for my go");
    expect(prompt("plan", true)).toContain('update your "Plan" note and wait for my go');
  });

  it("is one line, so it can be typed into a shell", () => {
    for (const mode of ["plan", "start", "draft"] as const) {
      for (const resumed of [false, true]) expect(prompt(mode, resumed)).not.toMatch(/[\r\n]/);
    }
  });
});

describe("the folder a terminal runs in", () => {
  it("is the usual one unless you give another, absolute, relative, or from ~", () => {
    const base = tempDir();
    mkdirSync(path.join(base, "site"));
    expect(resolveFolder(undefined, base)).toEqual({ folder: base, error: null });
    expect(resolveFolder("  ", base)).toEqual({ folder: base, error: null });
    expect(resolveFolder("site", base).folder).toBe(path.join(base, "site"));
    expect(resolveFolder(path.join(base, "site"), "/").folder).toBe(path.join(base, "site"));
    expect(resolveFolder("~", base).folder).toBe(realpathSync(homedir()));
  });

  it("is the real path behind a symbolic link, the way claude keeps its chats", () => {
    const base = tempDir();
    mkdirSync(path.join(base, "real"));
    symlinkSync(path.join(base, "real"), path.join(base, "link"));
    expect(resolveFolder("link", base).folder).toBe(path.join(base, "real"));
  });

  it("must exist and be a folder", () => {
    const base = tempDir();
    writeFileSync(path.join(base, "file.txt"), "");
    expect(resolveFolder("missing", base)).toEqual({
      folder: null,
      error: "The folder missing doesn't exist.",
    });
    expect(resolveFolder("file.txt", base).error).toBe("file.txt is a file, not a folder.");
  });

  it("is quoted for the shell only when it needs to be", () => {
    expect(shellArg("/Users/me/work/site-1", false)).toBe("/Users/me/work/site-1");
    expect(shellArg("/Users/me/My Site", false)).toBe("'/Users/me/My Site'");
    expect(shellArg("/tmp/it's; rm -rf ~", false)).toBe("'/tmp/it'\\''s; rm -rf ~'");
    expect(shellArg("C:\\Users\\me\\it's", true)).toBe("'C:\\Users\\me\\it''s'");
  });

  it("chooses whose chats GET /api/terminal/chats lists", async () => {
    const claudeConfig = tempDir();
    vi.stubEnv("CLAUDE_CONFIG_DIR", claudeConfig);
    cleanups.push(() => void vi.unstubAllEnvs());
    const usual = tempDir();
    const other = tempDir();
    for (const [folder, title] of [
      [usual, "In the app"],
      [other, "On the website"],
    ]) {
      const dir = claudeChatsDir(folder!);
      mkdirSync(dir, { recursive: true });
      const line = { type: "user", message: { role: "user", content: title } };
      writeFileSync(path.join(dir, `${path.basename(folder!)}.jsonl`), JSON.stringify(line));
    }
    const { app } = createTestApp({ TERMINAL_FOLDER: usual });
    const titles = async (query: string) =>
      (await request(app).get(`/api/terminal/chats${query}`).expect(200)).body.items.map(
        (chat: { title: string }) => chat.title,
      );
    expect(await titles("")).toEqual(["In the app"]);
    expect(await titles(`?folder=${encodeURIComponent(other)}`)).toEqual(["On the website"]);
    expect(await titles(`?folder=${encodeURIComponent(path.join(other, "nope"))}`)).toEqual([]);
  });
});

describe("changes from outside the app", () => {
  it("tell the open pages to reload, but the app's own changes don't", async () => {
    const config = loadConfig({ DATABASE_PATH: ":memory:" });
    const { db, sqlite } = openDatabase(config.databasePath);
    cleanups.push(() => void sqlite.close());
    const terminal = createTerminalManager(config);
    const changed = vi.spyOn(terminal, "dataChanged");
    const app = createApp({ db, config, terminal, logRequests: false, logChanges: false });

    await request(app).post("/api/tasks").send({ title: "From claude" }).expect(201);
    expect(changed).toHaveBeenCalledTimes(1);

    await request(app)
      .post("/api/tasks")
      .set(APP_CLIENT_HEADER, "web")
      .send({ title: "From the app" })
      .expect(201);
    await request(app).get("/api/tasks").expect(200);
    await request(app).post("/api/tasks").send({}).expect(400); // refused: nothing changed
    expect(changed).toHaveBeenCalledTimes(1);
  });
});

describe("the list of claude chats", () => {
  const folder = "/Users/me/work/work-hub";

  it("is read from claude's files for the folder", () => {
    expect(claudeChatsDir(folder, { CLAUDE_CONFIG_DIR: "/c" })).toBe(
      path.join("/c", "projects", "-Users-me-work-work-hub"),
    );
  });

  it("lists chats newest first, titled by name, summary or first message", async () => {
    const config = tempDir();
    const dir = claudeChatsDir(folder, { CLAUDE_CONFIG_DIR: config });
    mkdirSync(dir, { recursive: true });
    const chat = (id: string, lines: object[], hoursAgo: number) => {
      const file = path.join(dir, `${id}.jsonl`);
      writeFileSync(file, lines.map((line) => JSON.stringify(line)).join("\n"));
      const time = new Date(Date.now() - hoursAgo * 3_600_000);
      utimesSync(file, time, time);
    };
    const user = (content: unknown, extra = {}) => ({
      type: "user",
      message: { role: "user", content },
      ...extra,
    });
    chat(
      "first-message",
      [
        user("<command-name>/clear</command-name>"),
        user("Caveat: the messages below were generated by the user", { isMeta: true }),
        user([{ type: "tool_result", content: "x" }]),
        user([{ type: "text", text: "  Read issue #5\nand start working on it  " }]),
        user("A later message"),
      ],
      1,
    );
    chat("summary", [{ type: "summary", summary: "Fix closed subtasks" }, user("look")], 2);
    chat(
      "named",
      [
        user("hello"),
        { type: "summary", summary: "Old" },
        { type: "custom-title", customTitle: "Timer" },
      ],
      3,
    );
    chat("empty", [{ type: "queue-operation" }], 0);
    writeFileSync(path.join(dir, "notes.txt"), "not a chat");

    const chats = await listClaudeChats(folder, { env: { CLAUDE_CONFIG_DIR: config } });
    expect(chats.map(({ id, title }) => ({ id, title }))).toEqual([
      { id: "first-message", title: "Read issue #5 and start working on it" },
      { id: "summary", title: "Fix closed subtasks" },
      { id: "named", title: "Timer" },
    ]);

    const one = await listClaudeChats(folder, { env: { CLAUDE_CONFIG_DIR: config }, limit: 1 });
    expect(one.map((c) => c.id)).toEqual(["first-message"]);
  });

  it("is empty when the folder has no chats yet", async () => {
    expect(await listClaudeChats(folder, { env: { CLAUDE_CONFIG_DIR: tempDir() } })).toEqual([]);
  });
});

// The real thing: a terminal host process, a shell in a pseudo terminal, and a WebSocket. Not on
// Windows, where the shell is PowerShell and its start-up is too slow for a quick test.
describe.skipIf(process.platform === "win32")("terminals over the WebSocket", () => {
  /** A server with the terminal, its host's socket in a temporary folder. */
  async function startServer(dir: string, sharedConfig?: ReturnType<typeof loadConfig>) {
    const config =
      sharedConfig ??
      loadConfig({ DATABASE_PATH: ":memory:", TERMINAL_COMMAND: "echo ready-$((40+2))" });
    config.terminal = {
      ...config.terminal,
      folder: dir,
      socketPath: path.join(dir, "host.sock"),
      tokenPath: path.join(dir, "host.token"),
    };
    const { db, sqlite } = openDatabase(":memory:");
    const terminal = createTerminalManager(config);
    const app = createApp({ db, config, terminal, logRequests: false, logChanges: false });
    const server: Server = await new Promise((resolve) => {
      const started = app.listen(0, "127.0.0.1", () => resolve(started));
    });
    const port = (server.address() as AddressInfo).port;
    attachTerminalSocket(server, { manager: terminal, isEnabled: () => true, ports: [port] });
    const stop = async () => {
      terminal.close();
      await new Promise((resolve) => server.close(resolve));
      sqlite.close();
    };
    return { app, config, port, terminal, stop };
  }

  /** Connects like the app's page, collecting what the server sends. */
  async function connect(port: number) {
    const messages: TerminalServerMessage[] = [];
    const ws = new WebSocket(`ws://127.0.0.1:${port}/api/terminal`, {
      headers: { Origin: `http://localhost:${port}` },
    });
    ws.on("message", (raw) => messages.push(JSON.parse(String(raw)) as TerminalServerMessage));
    await new Promise((resolve, reject) => ws.once("open", resolve).once("error", reject));
    const waitFor = async <T extends TerminalServerMessage>(
      test: (message: TerminalServerMessage) => message is T,
    ): Promise<T> => {
      await vi.waitFor(() => expect(messages.some(test)).toBe(true), { timeout: 10_000 });
      return messages.find(test) as T;
    };
    return { ws, messages, waitFor };
  }

  const output = (messages: TerminalServerMessage[], id: string) =>
    messages.map((m) => (m.type === "output" && m.sessionId === id ? m.data : "")).join("");

  it("opens a terminal that runs the command, and keeps it when the server restarts", async () => {
    // The host waits for a server this long before it ends, closing its terminals.
    vi.stubEnv("WORKHUB_TERMINAL_IDLE_MS", "1500");
    cleanups.push(() => void vi.unstubAllEnvs());
    const dir = tempDir();
    const first = await startServer(dir);
    const page = await connect(first.port);
    await page.waitFor(
      (m): m is Extract<TerminalServerMessage, { type: "sessions" }> => m.type === "sessions",
    );

    page.ws.send(JSON.stringify({ type: "open", cols: 80, rows: 24 }));
    const { sessionId } = await page.waitFor(
      (m): m is Extract<TerminalServerMessage, { type: "opened" }> => m.type === "opened",
    );
    await vi.waitFor(() => expect(output(page.messages, sessionId)).toContain("ready-42"), {
      timeout: 10_000,
    });
    page.ws.send(JSON.stringify({ type: "input", sessionId, data: "echo typed-$((6*7))\r" }));
    await vi.waitFor(() => expect(output(page.messages, sessionId)).toContain("typed-42"), {
      timeout: 10_000,
    });

    // A restart: the server goes, the host stays, and a new server picks the terminal up again.
    await first.stop();
    const second = await startServer(dir, first.config);
    const again = await connect(second.port);
    const snapshot = await again.waitFor(
      (m): m is Extract<TerminalServerMessage, { type: "snapshot" }> => m.type === "snapshot",
    );
    expect(snapshot.sessionId).toBe(sessionId);
    expect(snapshot.output).toContain("typed-42");
    expect(second.terminal.status(true).running).toBe(1);

    again.ws.send(JSON.stringify({ type: "close", sessionId }));
    await vi.waitFor(() => expect(second.terminal.status(true).running).toBe(0), {
      timeout: 5_000,
    });
    again.ws.close();
    await second.stop();
  }, 30_000);

  it("opens a claude chat in the folder you choose, with the extra folders", async () => {
    vi.stubEnv("WORKHUB_TERMINAL_IDLE_MS", "1500");
    cleanups.push(() => void vi.unstubAllEnvs());
    const dir = tempDir();
    const project = path.join(dir, "my project");
    const extra = path.join(dir, "it's shared");
    mkdirSync(project);
    mkdirSync(extra);
    // A stand-in for claude, which prints what it was started with and where.
    const bin = path.join(dir, "bin");
    mkdirSync(bin);
    writeFileSync(path.join(bin, "claude"), '#!/bin/sh\necho "in:$(pwd)"\necho "args:$*"\n');
    chmodSync(path.join(bin, "claude"), 0o755);
    const config = loadConfig({
      DATABASE_PATH: ":memory:",
      TERMINAL_COMMAND: path.join(bin, "claude"),
    });
    const server = await startServer(dir, config);
    cleanups.push(server.stop);
    const page = await connect(server.port);
    cleanups.push(() => void page.ws.close());

    page.ws.send(JSON.stringify({ type: "open", cols: 200, rows: 24, folder: "nowhere" }));
    const refused = await page.waitFor(
      (m): m is Extract<TerminalServerMessage, { type: "error" }> => m.type === "error",
    );
    expect(refused.message).toBe("The folder nowhere doesn't exist.");

    page.ws.send(
      JSON.stringify({ type: "open", cols: 200, rows: 24, folder: project, addDirs: [extra] }),
    );
    const { sessionId } = await page.waitFor(
      (m): m is Extract<TerminalServerMessage, { type: "opened" }> => m.type === "opened",
    );
    const session = (
      page.messages.findLast((m) => m.type === "sessions") as Extract<
        TerminalServerMessage,
        { type: "sessions" }
      >
    ).sessions.find((s) => s.id === sessionId);
    expect(session).toMatchObject({
      folder: project,
      addDirs: [extra],
      chatId: expect.any(String),
    });
    await vi.waitFor(
      () => {
        const text = output(page.messages, sessionId);
        expect(text).toContain(`in:${project}`);
        expect(text).toContain(`args:--session-id ${session!.chatId} --add-dir ${extra}`);
      },
      { timeout: 10_000 },
    );
    page.ws.send(JSON.stringify({ type: "close", sessionId }));
    await vi.waitFor(() => expect(server.terminal.status(true).running).toBe(0), {
      timeout: 5_000,
    });
  }, 30_000);

  it("sends a task to an agent: its folder, its prompt, and the chat it resumes", async () => {
    vi.stubEnv("WORKHUB_TERMINAL_IDLE_MS", "1500");
    cleanups.push(() => void vi.unstubAllEnvs());
    const dir = tempDir();
    const clientFolder = path.join(dir, "client site");
    const projectFolder = path.join(dir, "project");
    mkdirSync(clientFolder);
    mkdirSync(projectFolder);
    // A stand-in for claude, which prints where it runs and what it was started with.
    const bin = path.join(dir, "bin");
    mkdirSync(bin);
    writeFileSync(path.join(bin, "claude"), '#!/bin/sh\necho "in:$(pwd)"\necho "args:$*"\n');
    chmodSync(path.join(bin, "claude"), 0o755);
    const config = loadConfig({
      DATABASE_PATH: ":memory:",
      TERMINAL_COMMAND: path.join(bin, "claude"),
    });
    const server = await startServer(dir, config);
    cleanups.push(server.stop);
    const page = await connect(server.port);
    cleanups.push(() => void page.ws.close());

    const api = request(server.app);
    const client = (await api.post("/api/clients").send({ name: "Acme", workFolder: clientFolder }))
      .body;
    const project = (await api.post("/api/projects").send({ clientId: client.id, name: "Site" }))
      .body;
    const task = (
      await api
        .post("/api/tasks")
        .send({ title: "Fix it", clientId: client.id, projectId: project.id })
    ).body;
    const open = (message: object) =>
      page.ws.send(JSON.stringify({ type: "open", cols: 300, rows: 24, ...message }));
    const lastError = () =>
      (page.messages.findLast((m) => m.type === "error") as { message: string } | undefined)
        ?.message;

    // An agent may only be sent tasks marked for it.
    open({ taskId: task.id });
    await vi.waitFor(() => expect(lastError()).toContain(`isn't marked "An agent can do this"`));
    open({ taskId: 9999 });
    await vi.waitFor(() => expect(lastError()).toBe("Task #9999 doesn't exist."));
    await api.patch(`/api/tasks/${task.id}`).send({ agentAllowed: true }).expect(200);

    // The client's work folder is where it starts, with the prompt as claude's first argument.
    open({ taskId: task.id });
    const first = await page.waitFor(
      (m): m is Extract<TerminalServerMessage, { type: "opened" }> => m.type === "opened",
    );
    await vi.waitFor(
      () => {
        const text = output(page.messages, first.sessionId);
        expect(text).toContain(`in:${clientFolder}`);
        expect(text).toMatch(/args:--session-id [\w-]+ Work on Work Hub task #\d+\./);
        expect(text).toContain("Plan first");
      },
      { timeout: 10_000 },
    );
    const chatId = (await api.get(`/api/tasks/${task.id}`)).body.agentChat;
    expect(chatId).toMatchObject({ chatId: expect.any(String), folder: clientFolder });

    // The chat is open still: sending again switches to it, and says so.
    open({ taskId: task.id });
    await vi.waitFor(() => expect(lastError()).toContain("is open already"));
    page.ws.send(JSON.stringify({ type: "close", sessionId: first.sessionId }));
    await vi.waitFor(() => expect(server.terminal.status(true).running).toBe(0), {
      timeout: 5_000,
    });

    // Once closed, sending it again resumes the same chat, from the same folder.
    page.messages.length = 0;
    // The project's work folder would win over the client's for a new chat.
    await api.patch(`/api/projects/${project.id}`).send({ workFolder: projectFolder });
    open({ taskId: task.id, mode: "start" });
    const second = await page.waitFor(
      (m): m is Extract<TerminalServerMessage, { type: "opened" }> => m.type === "opened",
    );
    await vi.waitFor(
      () => {
        const text = output(page.messages, second.sessionId);
        expect(text).toContain(`in:${clientFolder}`);
        expect(text).toContain(`args:--resume ${chatId.chatId} Continue working on Work Hub task`);
        expect(text).toContain("without waiting for my go");
      },
      { timeout: 10_000 },
    );
    page.ws.send(JSON.stringify({ type: "close", sessionId: second.sessionId }));
    await vi.waitFor(() => expect(server.terminal.status(true).running).toBe(0), {
      timeout: 5_000,
    });

    // A new chat instead starts in the project's folder, and becomes the task's chat.
    page.messages.length = 0;
    open({ taskId: task.id, newChat: true });
    const third = await page.waitFor(
      (m): m is Extract<TerminalServerMessage, { type: "opened" }> => m.type === "opened",
    );
    await vi.waitFor(
      () => expect(output(page.messages, third.sessionId)).toContain(`in:${projectFolder}`),
      {
        timeout: 10_000,
      },
    );
    const now = (await api.get(`/api/tasks/${task.id}`)).body.agentChat;
    expect(now.folder).toBe(projectFolder);
    expect(now.chatId).not.toBe(chatId.chatId);
    page.ws.send(JSON.stringify({ type: "close", sessionId: third.sessionId }));
    await vi.waitFor(() => expect(server.terminal.status(true).running).toBe(0), {
      timeout: 5_000,
    });
  }, 40_000);

  it("types the prompt as a draft, without sending it", async () => {
    vi.stubEnv("WORKHUB_TERMINAL_IDLE_MS", "1500");
    cleanups.push(() => void vi.unstubAllEnvs());
    const dir = tempDir();
    // A stand-in for claude that draws something, then reads a line like its input box does.
    const bin = path.join(dir, "bin");
    mkdirSync(bin);
    writeFileSync(
      path.join(bin, "claude"),
      `#!/bin/sh\necho "args:$*"\nhead -c 400 /dev/zero | tr '\\0' x\necho\nread -r line\necho "sent:$line"\n`,
    );
    chmodSync(path.join(bin, "claude"), 0o755);
    const config = loadConfig({
      DATABASE_PATH: ":memory:",
      TERMINAL_COMMAND: path.join(bin, "claude"),
    });
    const server = await startServer(dir, config);
    cleanups.push(server.stop);
    const page = await connect(server.port);
    cleanups.push(() => void page.ws.close());
    const api = request(server.app);
    const task = (await api.post("/api/tasks").send({ title: "Draft it", agentAllowed: true }))
      .body;

    page.ws.send(
      JSON.stringify({ type: "open", cols: 300, rows: 24, taskId: task.id, mode: "draft" }),
    );
    const { sessionId } = await page.waitFor(
      (m): m is Extract<TerminalServerMessage, { type: "opened" }> => m.type === "opened",
    );
    // claude gets no prompt in its arguments: the text is typed once it has drawn itself.
    await vi.waitFor(
      () => expect(output(page.messages, sessionId)).toMatch(/args:--session-id [\w-]+\r?\n/),
      {
        timeout: 10_000,
      },
    );
    await new Promise((resolve) => setTimeout(resolve, 2500));
    expect(output(page.messages, sessionId)).not.toContain("sent:");
    // Enter sends it: the stand-in read the whole prompt as one line.
    page.ws.send(JSON.stringify({ type: "input", sessionId, data: "\r" }));
    await vi.waitFor(
      () =>
        expect(output(page.messages, sessionId)).toContain(
          `sent:Work on Work Hub task #${task.id}.`,
        ),
      { timeout: 10_000 },
    );
    page.ws.send(JSON.stringify({ type: "close", sessionId }));
    await vi.waitFor(() => expect(server.terminal.status(true).running).toBe(0), {
      timeout: 5_000,
    });
  }, 40_000);

  it("refuses a page from another site", async () => {
    const dir = tempDir();
    const server = await startServer(dir);
    cleanups.push(server.stop);
    const ws = new WebSocket(`ws://127.0.0.1:${server.port}/api/terminal`, {
      headers: { Origin: "http://evil.example" },
    });
    const status = await new Promise<number>((resolve) =>
      ws.on("unexpected-response", (_req, res) => resolve(res.statusCode ?? 0)),
    );
    expect(status).toBe(403);
  });
});
