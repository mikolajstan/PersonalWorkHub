import type { RequestHandler } from "express";
import type { LogLevel } from "../config";
import { log } from "../lib/log";

/**
 * Prints one line per API request, e.g. "[2026-12-06 14:05:09] GET /api/tasks 200 (1.2 ms)".
 *
 * At the "info" level (the default), it leaves out lines that only say the app is still open:
 * the web app's health checks, and 304 Not Modified answers (the browser asked again and the
 * data hadn't changed, so it reused its copy). Set LOG_LEVEL=debug in .env to see those too.
 */
export function requestLog(level: LogLevel): RequestHandler {
  return (req, res, next) => {
    // The docs page loads a handful of script and style files; they'd only add noise.
    if (req.originalUrl.startsWith("/api/docs")) return next();

    const started = performance.now();
    res.on("finish", () => {
      if (level !== "debug" && isRoutine(req.originalUrl, res.statusCode)) return;
      const ms = (performance.now() - started).toFixed(1);
      log(`${req.method} ${req.originalUrl} ${res.statusCode} (${ms} ms)`);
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
