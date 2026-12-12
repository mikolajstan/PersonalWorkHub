import type { Request, RequestHandler } from "express";
import { AGENT_USER_AGENT, APP_CLIENT_HEADER, APP_SENDER } from "@workhub/shared";
import { runWithSender } from "../lib/log";

/**
 * Who sent a request: "the app" (the web app marks its requests), "a browser" (e.g. a URL
 * opened by hand), an agent as it names itself (`claude-agent (task #72)`), or the program that
 * says who it is, such as curl/8.7.1 from claude in the terminal.
 */
export function sender(req: Request): string {
  if (req.get(APP_CLIENT_HEADER)) return APP_SENDER;
  const agent = req.get("user-agent")?.trim().replace(/\s+/g, " ");
  if (!agent) return "an unnamed program";
  if (agent.startsWith("Mozilla/")) return "a browser";
  // An agent's whole name, which says which task it works on; another program's first word.
  const isAgent = agent.startsWith(AGENT_USER_AGENT);
  const name = isAgent ? agent : agent.split(" ")[0]!;
  const max = isAgent ? 80 : 40;
  return name.length > max ? `${name.slice(0, max - 1)}…` : name;
}

/**
 * Remembers who sent each request while it's handled, so every change written to the log says
 * who made it (lib/log.ts logChange), at every log level. It comes after the body is read:
 * reading it loses what was remembered before.
 */
export function rememberSender(): RequestHandler {
  return (req, _res, next) => runWithSender(sender(req), next);
}
