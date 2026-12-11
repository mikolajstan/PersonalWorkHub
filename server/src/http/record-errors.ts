import type { ErrorRequestHandler } from "express";
import type { Db } from "../db";
import { logError } from "../lib/log";
import { recordError } from "../services/notifications";
import { describeError, withDetails } from "./errors";

const READS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Adds a notification for each change the API refuses (a POST, PATCH or DELETE that ends in an
 * error), so the bell's list keeps what went wrong after its pop-up is gone. Reads that fail
 * aren't changes, and the notification routes' own answers (like "already popped up") are part
 * of how the app works, so neither is recorded. The error is then answered as usual.
 */
export function recordRefusedChanges(db: Db): ErrorRequestHandler {
  return (err: unknown, req, _res, next) => {
    if (!READS.has(req.method) && !req.path.startsWith("/notifications")) {
      const { message, details } = describeError(err);
      try {
        recordError(db, {
          message: withDetails(message, details),
          request: `${req.method} /api${req.path}`,
          taskId: Number(/^\/tasks\/(\d+)/.exec(req.path)?.[1]) || null,
        });
      } catch (recordingError) {
        // A notification that can't be saved mustn't hide the original error.
        logError("server", "Couldn't record a notification:", recordingError);
      }
    }
    next(err);
  };
}
