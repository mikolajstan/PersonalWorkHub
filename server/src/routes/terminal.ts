import {
  TerminalChatListSchema,
  TerminalChatQuerySchema,
  TerminalStatusSchema,
} from "@workhub/shared";
import type { Db } from "../db";
import { defineRoute, type ApiContext } from "../http/route";
import { getSettings } from "../services/settings";
import { listClaudeChats } from "../terminal/chats";
import { resolveFolder } from "../terminal/folders";
import type { TerminalManager } from "../terminal/manager";

export function terminalRoutes(
  api: ApiContext,
  { db, terminal, folder }: { db: Db; terminal: TerminalManager; folder: string },
): void {
  const tag = "Terminal";

  defineRoute(
    api,
    {
      method: "get",
      path: "/terminal",
      tag,
      summary: "Read the terminal module's state",
      description:
        "The terminal itself is a WebSocket at /api/terminal, which only this app's own page on this computer can open.",
      response: TerminalStatusSchema,
    },
    () => terminal.status(getSettings(db).terminalEnabled),
  );

  defineRoute(
    api,
    {
      method: "get",
      path: "/terminal/chats",
      tag,
      summary: "List the latest claude chats in the terminal's folder",
      description:
        "Newest first, at most 30, in the folder you give or the terminal's usual one. Read from claude's own files (~/.claude/projects). Empty when the terminal module is off or the folder doesn't exist.",
      query: TerminalChatQuerySchema,
      response: TerminalChatListSchema,
    },
    async ({ query }) => {
      if (!getSettings(db).terminalEnabled || !terminal.runsClaude) return { items: [] };
      const resolved = resolveFolder(query.folder, folder);
      return { items: resolved.folder ? await listClaudeChats(resolved.folder) : [] };
    },
  );
}
