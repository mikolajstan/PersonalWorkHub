import { McpStatusSchema } from "@workhub/shared";
import type { Config } from "../config";
import type { Db } from "../db";
import { defineRoute, type ApiContext } from "../http/route";
import { getSettings } from "../services/settings";

// Only what the app's pages ask about the MCP server. The server itself is at /mcp, outside /api
// (src/mcp), and speaks MCP rather than this API, so it isn't in the OpenAPI description.
export function mcpRoutes(
  api: ApiContext,
  { db, config, url }: { db: Db; config: Config; url: string },
): void {
  defineRoute(
    api,
    {
      method: "get",
      path: "/mcp",
      tag: "MCP server",
      summary: "Read the MCP server's state",
      description:
        "The MCP server itself is at /mcp (not under /api): AI apps such as claude connect to it to use the Work Hub's tools.",
      response: McpStatusSchema,
    },
    () => ({ enabled: getSettings(db).mcpEnabled, url, database: config.database }),
  );
}
