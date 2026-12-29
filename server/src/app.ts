import express from "express";
import swaggerUi from "swagger-ui-express";
import type { Config } from "./config";
import type { Db } from "./db";
import { apiNotFound, errorHandler } from "./http/errors";
import { hostCheck } from "./http/host-check";
import { outsideChanges } from "./http/outside-changes";
import { recordRefusedChanges } from "./http/record-errors";
import { requestLog } from "./http/request-log";
import { rememberSender } from "./http/sender";
import { claudeRunner, type RunAgent } from "./lib/agent";
import { mountMcp } from "./mcp/endpoint";
import { setChangeLogging, setLogLevel } from "./lib/log";
import type { ApiContext } from "./http/route";
import { redirectToDevServer, serveWebApp } from "./http/web-app";
import { buildOpenApiDocument, createRegistry } from "./openapi";
import { clientRoutes } from "./routes/clients";
import { dashboardRoutes } from "./routes/dashboard";
import { backupRoutes } from "./routes/backups";
import { groupRoutes } from "./routes/groups";
import { healthRoutes } from "./routes/health";
import { mcpRoutes } from "./routes/mcp";
import { myDayRoutes } from "./routes/my-day";
import { reviewRoutes } from "./routes/review";
import { notificationRoutes } from "./routes/notifications";
import { projectRoutes } from "./routes/projects";
import { settingsRoutes } from "./routes/settings";
import { taskEventRoutes } from "./routes/task-events";
import { taskStatusRoutes } from "./routes/task-statuses";
import { tagRoutes } from "./routes/tags";
import { taskRoutes } from "./routes/tasks";
import { terminalRoutes } from "./routes/terminal";
import { getAgentTask, getChatEffort, rememberAgentChat } from "./services/agent-chats";
import { getSettings } from "./services/settings";
import { TerminalManager } from "./terminal/manager";

export interface AppOptions {
  db: Db;
  config: Config;
  /** Print a line for each API request. Tests turn it off. */
  logRequests?: boolean;
  /** Print a line for each change (to a task, a client, the settings…). Tests turn it off. */
  logChanges?: boolean;
  /** The terminals (src/terminal). index.ts makes the one that serves its WebSocket too. */
  terminal?: TerminalManager;
  /** Writes the review's summaries. Tests pass a stand-in so no real agent runs. */
  summaryAgent?: RunAgent;
}

/** The server's address, as programs on this computer reach it (e.g. claude in the terminal). */
function localUrl(config: Config): string {
  const anyAddress = ["0.0.0.0", "::", "127.0.0.1", "localhost", "::1"].includes(config.host);
  const host = anyAddress
    ? "127.0.0.1"
    : config.host.includes(":")
      ? `[${config.host}]`
      : config.host;
  return `http://${host}:${config.port}`;
}

/** The API's address on this computer. */
export function localApiUrl(config: Config): string {
  return `${localUrl(config)}/api`;
}

/** The MCP server's address on this computer. */
export function localMcpUrl(config: Config): string {
  return `${localUrl(config)}/mcp`;
}

export function createTerminalManager(config: Config): TerminalManager {
  return new TerminalManager({
    config: config.terminal,
    apiUrl: localApiUrl(config),
    mcpUrl: localMcpUrl(config),
    database: config.database,
  });
}

/**
 * Builds the Express application without starting it, so tests can send it requests
 * directly. index.ts is what actually listens on a port.
 *
 * A request passes through the middleware below in order, top to bottom.
 */
export function createApp({
  db,
  config,
  logRequests = true,
  logChanges = true,
  terminal = createTerminalManager(config),
  summaryAgent = claudeRunner(config.summaryAgent),
}: AppOptions): express.Express {
  // Send to agent: the terminal finds the task, and keeps the chat it was sent to, in the database.
  terminal.setTaskSource({
    find: (taskId) => getAgentTask(db, taskId),
    remember: (taskId, chat) => rememberAgentChat(db, taskId, chat),
    effortOf: (chatId) => getChatEffort(db, chatId),
  });
  // Whether the MCP server is on, for the chats in the terminal (see terminal/manager.ts).
  terminal.setMcpEnabled(() => getSettings(db).mcpEnabled);
  const app = express();
  app.disable("x-powered-by");
  app.use(hostCheck(config.allowedHosts));

  // ---- The JSON API, under /api ----
  const api: ApiContext = { router: express.Router(), registry: createRegistry() };
  // The log starts at the level from .env; Settings can change it while the server runs.
  setLogLevel(config.logLevel);
  if (logRequests) api.router.use(requestLog());
  setChangeLogging(logChanges);
  // Changes from claude in the terminal (or any script) make the open pages reload their data.
  api.router.use(outsideChanges(() => terminal.dataChanged()));
  api.router.use(express.json({ limit: "1mb" }));
  // Each change in the log says who made it: the app, an agent, a program.
  api.router.use(rememberSender());

  healthRoutes(api, { db, version: config.version, database: config.database });
  taskRoutes(api, { db });
  myDayRoutes(api, { db });
  reviewRoutes(api, { db, run: summaryAgent, model: config.summaryAgent.model });
  taskEventRoutes(api, { db });
  clientRoutes(api, { db });
  projectRoutes(api, { db });
  groupRoutes(api, { db });
  tagRoutes(api, { db });
  taskStatusRoutes(api, { db });
  settingsRoutes(api, { db, terminal, config });
  backupRoutes(api, { db, config });
  dashboardRoutes(api, { db });
  notificationRoutes(api, { db });
  terminalRoutes(api, { db, terminal, folder: config.terminal.folder });
  mcpRoutes(api, { db, config, url: localMcpUrl(config) });

  const openApiDocument = buildOpenApiDocument(api.registry, config.version);
  api.router.get("/openapi.json", (_req, res) => {
    res.json(openApiDocument);
  });
  api.router.use(
    "/docs",
    swaggerUi.serve,
    swaggerUi.setup(openApiDocument, { customSiteTitle: "Work Hub API" }),
  );
  api.router.use(apiNotFound);
  // Errors in the routes above pass through here on their way to errorHandler.
  api.router.use(recordRefusedChanges(db));
  app.use("/api", api.router);

  // ---- The MCP server, for AI apps: before the web app, which takes every other address ----
  mountMcp(app, { db, config, logRequests, onChange: () => terminal.dataChanged() });

  // ---- The web app: from Vite during development, otherwise the build, when there is one ----
  if (config.webDevPort) redirectToDevServer(app, config.webDevPort);
  else serveWebApp(app, config.webDistDir);

  app.use(errorHandler);
  return app;
}
