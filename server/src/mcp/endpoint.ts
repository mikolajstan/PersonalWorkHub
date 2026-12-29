import { toNodeHandler } from "@modelcontextprotocol/node";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import express, { type RequestHandler } from "express";
import { MCP_SERVER_NAME } from "@workhub/shared";
import type { Config } from "../config";
import { sendError } from "../http/errors";
import { originCheck } from "../http/host-check";
import { logWarn } from "../lib/log";
import { getSettings } from "../services/settings";
import { registerProjectTools } from "./project-tools";
import { registerReadTools } from "./read-tools";
import type { McpDeps } from "./tool-runner";
import { registerWriteTools } from "./write-tools";

// The MCP server (Model Context Protocol): AI apps such as claude connect to /mcp and get the
// Work Hub's tools. The tools call the services directly, like the API's routes do.

/** What a client puts in front of the model at the start of a chat. Kept short on purpose. */
function instructions(database: Config["database"]): string {
  const text = `Personal Work Hub holds the user's tasks, clients and projects. Use these tools when they mention a task number (such as #42), a client, a project, "my tasks" or "my day".

To work on a task, call get_guidelines first, then get_task. Where guidelines differ, the more specific ones win: the agent guidelines, then the client's, then the project's.

Work only on tasks marked "An agent can do this" (agentAllowed), unless the user asks for a task by name or number. Track your time: start_timer when you start, stop_timer with a short note when you're done or need the user, always before you end your turn.

Nothing can be deleted here, and settings can't be changed.`;
  return database === "dev"
    ? `${text}\n\nThis is the dev copy of the Work Hub, not the real data.`
    : text;
}

export function mountMcp(app: express.Express, deps: McpDeps): void {
  const { db, config, logRequests } = deps;

  // A new server for every request: nothing is remembered between them. Clients of the older
  // protocol (which starts with "initialize") are served the same way.
  const handler = createMcpHandler(
    ({ requestInfo }) => {
      const server = new McpServer(
        { name: MCP_SERVER_NAME, title: "Personal Work Hub", version: config.version },
        { instructions: instructions(config.database) },
      );
      const headers = requestInfo?.headers ?? new Headers();
      registerReadTools(server, deps, headers);
      registerWriteTools(server, deps, headers);
      registerProjectTools(server, deps, headers);
      return server;
    },
    {
      onerror: (error) => {
        if (logRequests) logWarn("request", `MCP: ${error.message}`);
      },
    },
  );
  const node = toNodeHandler(handler);

  const whenEnabled: RequestHandler = (_req, res, next) => {
    if (getSettings(db).mcpEnabled) return next();
    // Not 401 or 403: claude would take those as a request to sign in.
    sendError(
      res,
      503,
      "mcp_off",
      "The MCP server is switched off. Turn it on in the Work Hub's Settings (App, Modules).",
    );
  };

  app.all(
    "/mcp",
    originCheck(config.allowedHosts),
    whenEnabled,
    express.json({ limit: "1mb" }),
    (req, res) => void node(req, res, req.body),
  );
}
