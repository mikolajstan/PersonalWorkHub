import type { CallToolResult, McpServer, ServerContext } from "@modelcontextprotocol/server";
import type { z } from "zod";
import type { Config } from "../config";
import type { Db } from "../db";
import { HttpError, withDetails } from "../http/errors";
import { logDebug, logError, logWarn, runWithSender } from "../lib/log";
import { recordError } from "../services/notifications";
import { agentSender } from "./agent-name";
import { compactJson } from "./views";

// What every tool has in common: naming who calls it, logging, errors and the answer's shape.
// A tool itself only says what it takes and what it does.

/** What the MCP server needs from the app. */
export interface McpDeps {
  db: Db;
  config: Config;
  /** Print a line for each tool call. Tests turn it off. */
  logRequests: boolean;
  /** Called after a tool changed data, so open pages reload it. */
  onChange: () => void;
}

export interface ToolDefinition<TInput extends z.ZodObject> {
  name: string;
  title: string;
  description: string;
  input: TInput;
  /** Set for a tool that changes data. idempotent: calling it again changes nothing more. */
  writes?: { idempotent: boolean };
  /** The task the call is about, if it's about one: it goes into the agent's name. */
  taskId?: (args: z.output<TInput>) => number | undefined;
  /** For answers that can be long: how many characters claude may take before cutting one. */
  maxResultChars?: number;
}

/** Adds one tool to the server. `run` returns the answer: text, or data to send as JSON. */
export function addTool<TInput extends z.ZodObject>(
  server: McpServer,
  { db, logRequests, onChange }: McpDeps,
  headers: Headers,
  tool: ToolDefinition<TInput>,
  run: (args: z.output<TInput>, sender: string) => unknown,
): void {
  const call = (args: z.output<TInput>, ctx: ServerContext): CallToolResult => {
    const started = performance.now();
    let taskId: number | undefined;
    let sender = agentSender(headers, ctx);
    const line = () =>
      `MCP ${tool.name} ${shorten(args)} (${(performance.now() - started).toFixed(1)} ms, by ${sender})`;
    try {
      taskId = tool.taskId?.(args);
      sender = agentSender(headers, ctx, taskId);
      const result = runWithSender(sender, () => run(args, sender));
      if (logRequests) logDebug("request", line());
      if (tool.writes) onChange();
      return text(typeof result === "string" ? result : compactJson(result));
    } catch (error) {
      if (!(error instanceof HttpError)) {
        logError("request", `Unexpected error in ${line()}:`, error);
        return {
          ...text("Something went wrong on the server. See the server log."),
          isError: true,
        };
      }
      const message = withDetails(error.message, error.details);
      if (logRequests) logWarn("request", `${line()} ${error.code}: ${message}`);
      // A change that was refused goes to the bell, as with the API (http/record-errors.ts).
      if (tool.writes) {
        try {
          recordError(db, { message, request: `MCP ${tool.name}`, taskId });
        } catch (recordingError) {
          logError("server", "Couldn't record a notification:", recordingError);
        }
      }
      return { ...text(`${error.code}: ${message}`), isError: true };
    }
  };

  server.registerTool(
    tool.name,
    {
      title: tool.title,
      description: tool.description,
      inputSchema: tool.input as z.ZodObject,
      annotations: tool.writes
        ? {
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: tool.writes.idempotent,
            openWorldHint: false,
          }
        : { readOnlyHint: true, openWorldHint: false },
      ...(tool.maxResultChars
        ? { _meta: { "anthropic/maxResultSizeChars": tool.maxResultChars } }
        : {}),
    },
    (args, ctx) => call(args as z.output<TInput>, ctx),
  );
}

const text = (value: string): CallToolResult => ({ content: [{ type: "text", text: value }] });

/** The arguments, cut short so one long note doesn't flood the log. */
function shorten(args: unknown): string {
  const json = JSON.stringify(args);
  return json.length > 200 ? `${json.slice(0, 200)}… (${json.length} characters)` : json;
}
