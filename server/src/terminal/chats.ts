import { open, readdir, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { TerminalChat } from "@workhub/shared";

// The claude chats started in the terminal's folder, for the list beside the terminal. claude
// keeps each chat as a file of JSON lines in ~/.claude/projects/<folder>/<chat id>.jsonl, where
// <folder> is the folder's path with every character other than a letter or digit made a "-".

/** How much of a chat file is read to find its title. Chat files can grow to many megabytes. */
const HEAD_BYTES = 256 * 1024;

export function claudeChatsDir(folder: string, env: NodeJS.ProcessEnv = process.env): string {
  const configDir = env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude");
  return path.join(configDir, "projects", folder.replace(/[^a-zA-Z0-9]/g, "-"));
}

/** The latest chats in a folder, newest first. Chats without a message yet are left out. */
export async function listClaudeChats(
  folder: string,
  { limit = 30, env = process.env }: { limit?: number; env?: NodeJS.ProcessEnv } = {},
): Promise<TerminalChat[]> {
  const dir = claudeChatsDir(folder, env);
  let names: string[];
  try {
    names = (await readdir(dir)).filter((name) => /^[\w-]+\.jsonl$/.test(name));
  } catch {
    return []; // No chats in this folder yet.
  }

  const files = await Promise.all(
    names.map(async (name) => {
      const file = path.join(dir, name);
      const info = await stat(file).catch(() => null);
      return info?.isFile()
        ? { file, id: name.slice(0, -".jsonl".length), mtime: info.mtime }
        : null;
    }),
  );
  const newest = files
    .filter((file) => file !== null)
    .sort((a, b) => b.mtime.getTime() - a.mtime.getTime());

  const chats: TerminalChat[] = [];
  // Read a few more than needed, as some turn out to have no message.
  for (const { file, id, mtime } of newest.slice(0, limit * 2)) {
    if (chats.length >= limit) break;
    const title = await chatTitle(file).catch(() => null);
    if (title) chats.push({ id, title, updatedAt: mtime.toISOString() });
  }
  return chats;
}

/** A chat's title: the one you gave it, claude's summary, or else your first message. */
export async function chatTitle(file: string): Promise<string | null> {
  const handle = await open(file, "r");
  let text: string;
  try {
    const buffer = Buffer.alloc(HEAD_BYTES);
    const { bytesRead } = await handle.read(buffer, 0, HEAD_BYTES, 0);
    text = buffer.subarray(0, bytesRead).toString("utf8");
  } finally {
    await handle.close();
  }

  let named: string | null = null;
  let summary: string | null = null;
  let firstMessage: string | null = null;
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    let entry: ChatLine;
    try {
      entry = JSON.parse(line) as ChatLine;
    } catch {
      continue; // The last line is usually cut off where the read stopped.
    }
    if (entry.type === "custom-title" && entry.customTitle) named = entry.customTitle;
    else if (entry.type === "summary" && entry.summary) summary = entry.summary;
    else if (!firstMessage && entry.type === "user" && !entry.isMeta && !entry.isSidechain) {
      firstMessage = messageText(entry.message?.content);
    }
  }
  const title = named ?? summary ?? firstMessage;
  return title ? shorten(title) : null;
}

interface ChatLine {
  type?: string;
  customTitle?: string;
  summary?: string;
  isMeta?: boolean;
  isSidechain?: boolean;
  message?: { content?: unknown };
}

/** What you typed, leaving out what claude adds itself (commands, reminders, tool results). */
function messageText(content: unknown): string | null {
  const parts =
    typeof content === "string"
      ? [content]
      : Array.isArray(content)
        ? content
            .filter((part): part is { type: "text"; text: string } => part?.type === "text")
            .map((part) => part.text)
        : [];
  const text = parts.find((part) => {
    const trimmed = part.trim();
    return trimmed && !trimmed.startsWith("<") && !trimmed.startsWith("Caveat:");
  });
  return text?.trim() ?? null;
}

function shorten(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > 100 ? `${line.slice(0, 99)}…` : line;
}
