import type { RequestHandler } from "express";
import { isDebugLogging, log, logDebug, logError } from "../lib/log";

/**
 * Logs one line per API request, e.g. "[2026-12-06 14:05:09] INFO  GET /api/tasks 200 (1.2 ms)".
 *
 * Lines that only say the app is still open are debug entries, so they show only while the log's
 * level is "debug": the web app's health checks, and 304 Not Modified answers (the browser asked
 * again and the data hadn't changed, so it reused its copy). Debug also adds the size of each
 * answer, and what each change sent. A failed request (status 500 or more) is an error entry.
 */
export function requestLog(): RequestHandler {
  return (req, res, next) => {
    // The docs page loads a handful of script and style files; they'd only add noise.
    if (req.originalUrl.startsWith("/api/docs")) return next();

    const started = performance.now();
    res.on("finish", () => {
      const ms = (performance.now() - started).toFixed(1);
      const size = isDebugLogging() ? answerSize(res.getHeader("content-length")) : "";
      const line = `${req.method} ${req.originalUrl} ${res.statusCode} (${ms} ms${size})`;

      if (res.statusCode >= 500) logError(line);
      else if (isRoutine(req.originalUrl, res.statusCode)) logDebug(line);
      else log(line);

      if (req.method !== "GET" && hasContent(req.body)) logDebug(`  sent ${shorten(req.body)}`);
    });
    next();
  };
}

/** A health check that went fine, or a 304: the requests the app makes on its own all day. */
function isRoutine(url: string, status: number): boolean {
  if (status === 304) return true;
  const isHealthCheck = url === "/api/health" || url.startsWith("/api/health?");
  return isHealthCheck && status < 400;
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
