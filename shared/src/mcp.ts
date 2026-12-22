import { z } from "zod";

// The MCP server: the address where AI apps such as claude find the Work Hub's tools (MCP is the
// Model Context Protocol, the common way to give such an app tools). The server runs it at /mcp.

/** The name the server gives itself, and the one clients add it under. */
export const MCP_SERVER_NAME = "work-hub";

export const McpStatusSchema = z
  .object({
    enabled: z
      .boolean()
      .meta({ description: "Whether the MCP server is switched on in Settings." }),
    url: z.string().meta({
      description: "The MCP server's address, as programs on this computer reach it.",
      example: "http://127.0.0.1:4310/mcp",
    }),
    database: z.enum(["live", "dev"]).meta({
      description: "Which data the tools work on: the real one, or the copy of npm run dev.",
    }),
  })
  .meta({ id: "McpStatus", description: "The MCP server." });
export type McpStatus = z.infer<typeof McpStatusSchema>;
