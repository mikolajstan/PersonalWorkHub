import type { Request, RequestHandler } from "express";
import { APP_CLIENT_HEADER, type ApiError } from "@workhub/shared";
import { isDebugLogging, logDebug, logError, logWarn } from "../lib/log";
import { withDetails } from "./errors";

/**
 * Logs the API's requests, as "Request" entries.
 *
 * A request the API refuses (status 400 to 499) is a warning, and one that fails (500 or more)
 * an error, so both show at every level, with the reason and who sent it:
 *
 *   WARN  Request  POST /api/task-notes/99/entries 404 not_found: Note 99 does not exist (2.1 ms, by curl/8.7.1)
 *
 * The requests that went fine are debug entries, so they only show while the log's level is
 * "debug": the changes they made are in the log anyway, in words (lib/log.ts logChange). Each has
 * its time, the size of the answer and who sent it, and a change also has what it sent.
 */
export function requestLog(): RequestHandler {
  return (req, res, next) => {
    // The docs page loads a handful of script and style files; they'd only add noise.
    if (req.originalUrl.startsWith("/api/docs")) return next();

    const started = performance.now();
    res.on("finish", () => {
      const ms = (performance.now() - started).toFixed(1);
      const status = res.statusCode;
      const request = `${req.method} ${req.originalUrl} ${status}`;

      if (status >= 400) {
        const reason = describeRefusal(status, res.locals.apiError as ApiError["error"]);
        const line = `${request}${reason} (${ms} ms, by ${sender(req)})`;
        if (status >= 500) logError("request", line);
        else logWarn("request", line);
      } else if (isDebugLogging()) {
        const size = answerSize(res.getHeader("content-length"));
        logDebug("request", `${request} (${ms} ms${size}, by ${sender(req)})`);
      }

      if (req.method !== "GET" && hasContent(req.body)) {
        logDebug("request", `  sent ${shorten(req.body)}`);
      }
    });
    next();
  };
}

/**
 * " not_found: Task 99 does not exist", with each problem validation found. A server error's
 * message only says to look in the log, where the error itself already is: its code is enough.
 */
function describeRefusal(status: number, error: ApiError["error"] | undefined): string {
  if (!error) return "";
  if (status >= 500) return ` ${error.code}`;
  return ` ${error.code}: ${withDetails(error.message, error.details)}`;
}

/**
 * Who sent a request: "the app" (the web app marks its requests), "a browser" (e.g. a URL
 * opened by hand), or the program that says who it is, such as curl/8.7.1 from claude in the
 * terminal.
 */
function sender(req: Request): string {
  if (req.get(APP_CLIENT_HEADER)) return "the app";
  const agent = req.get("user-agent")?.trim();
  if (!agent) return "an unnamed program";
  if (agent.startsWith("Mozilla/")) return "a browser";
  const product = agent.split(/\s+/)[0]!;
  return product.length > 40 ? `${product.slice(0, 39)}…` : product;
}

/** ", 3.4 kB" from a Content-Length header, or nothing when there isn't one. */
function answerSize(header: number | string | string[] | undefined): string {
  const bytes = Number(header);
  if (header === undefined || !Number.isFinite(bytes)) return "";
  return bytes < 1000 ? `, ${bytes} B` : `, ${(bytes / 1000).toFixed(1)} kB`;
}

function hasContent(body: unknown): boolean {
  return typeof body === "object" && body !== null && Object.keys(body).length > 0;
}

/** The body as JSON, cut after 300 characters so one big change doesn't flood the log. */
function shorten(body: unknown): string {
  const json = JSON.stringify(body);
  return json.length > 300 ? `${json.slice(0, 300)}… (${json.length} characters)` : json;
}
