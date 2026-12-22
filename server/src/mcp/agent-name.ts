import { CLIENT_INFO_META_KEY, type ServerContext } from "@modelcontextprotocol/server";
import { AGENT_USER_AGENT, MCP_AGENT_NAME } from "@workhub/shared";

/**
 * Who is calling a tool, as the history, the log and time entries name them: "claude-agent" for
 * claude, "mcp-agent cursor" for another app, with " (task #12)" when the call is about a task.
 * These are the names isAgentSender (shared) knows.
 */
export function agentSender(headers: Headers, ctx: ServerContext, taskId?: number): string {
  const envelope = ctx.mcpReq.envelope as Record<string, unknown> | undefined;
  const client = envelope?.[CLIENT_INFO_META_KEY] as { name?: string } | undefined;
  const name =
    [
      // For a bridge between the app and us, which would otherwise give its own name.
      headers.get("x-work-hub-agent"),
      // Sent with every request by newer clients; older ones only say it once, at the start.
      client?.name,
      headers.get("user-agent")?.trim().split("/")[0]?.split(" ")[0],
    ]
      .map(clean)
      .find(Boolean) ?? "";
  const agent = /^claude/i.test(name)
    ? AGENT_USER_AGENT
    : [MCP_AGENT_NAME, name].filter(Boolean).join(" ");
  return taskId === undefined ? agent : `${agent} (task #${taskId})`;
}

/** The name goes into the log and the history, so only plain characters, and not too many. */
const clean = (name: string | null | undefined): string =>
  (name ?? "")
    .replace(/[^\p{L}\p{N} ._-]/gu, "")
    .trim()
    .slice(0, 40)
    .trim();
