import { randomBytes } from "node:crypto";
import { renameSync, rmSync, writeFileSync } from "node:fs";
import { MCP_SERVER_NAME } from "@workhub/shared";
import { logWarn } from "../lib/log";

// The file that tells a claude chat in the app's terminal where the Work Hub's MCP server is, given
// to it with --mcp-config. It's a file, not JSON typed on the command line, because shells quote
// JSON differently, above all PowerShell.

/**
 * Writes the file and returns its path, or null when it can't be written. The chat then starts
 * without the tools: opening a terminal mustn't fail because of them.
 */
export function writeMcpConfig(file: string, url: string): string | null {
  const config = { mcpServers: { [MCP_SERVER_NAME]: { type: "http", url } } };
  const temporary = `${file}.${randomBytes(6).toString("hex")}.tmp`;
  try {
    // It lies in the shared temporary folder. "wx" only creates a new file, so one someone else put
    // there is never used, and 0o600 keeps others from changing ours. Renaming it over the old one
    // means a chat starting at this moment never finds the file missing or half written.
    writeFileSync(temporary, JSON.stringify(config), { flag: "wx", mode: 0o600 });
    renameSync(temporary, file);
    return file;
  } catch (error) {
    rmSync(temporary, { force: true });
    logWarn(
      "terminal",
      `Couldn't write ${file}, so this chat starts without the Work Hub tools: ${(error as Error).message}`,
    );
    return null;
  }
}
