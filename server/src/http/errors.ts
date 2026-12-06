import type { ErrorRequestHandler, RequestHandler, Response } from "express";
import type { ApiError } from "@workhub/shared";
import { logError } from "../lib/log";

/**
 * Throw this anywhere in a route handler to answer with an error, e.g.
 *   throw new HttpError(404, "task_not_found", `Task ${id} does not exist`);
 * Express 5 passes errors thrown in async handlers to `errorHandler` below on its own.
 */
export class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function sendError(
  res: Response,
  status: number,
  code: string,
  message: string,
  details?: unknown,
): void {
  const body: ApiError = {
    error: { code, message, ...(details === undefined ? {} : { details }) },
  };
  res.status(status).json(body);
}

/** Answers any /api request that no route matched. */
export const apiNotFound: RequestHandler = (req, res) => {
  sendError(res, 404, "not_found", `No API route for ${req.method} ${req.originalUrl}`);
};

/** The last middleware: turns every error into the standard JSON error shape. */
export const errorHandler: ErrorRequestHandler = (err: unknown, _req, res, next) => {
  if (res.headersSent) return next(err);

  if (err instanceof HttpError) {
    return sendError(res, err.status, err.code, err.message, err.details);
  }

  // express.json() reports malformed or oversized bodies as errors with a 4xx status and a type.
  if (isClientError(err)) {
    const code =
      err.type === "entity.parse.failed"
        ? "invalid_json"
        : err.type === "entity.too.large"
          ? "payload_too_large"
          : "bad_request";
    return sendError(res, err.status, code, err.message);
  }

  logError("Unexpected error:", err);
  sendError(res, 500, "internal_error", "Something went wrong on the server. See the server log.");
};

function isClientError(err: unknown): err is { status: number; type?: string; message: string } {
  if (typeof err !== "object" || err === null || !("status" in err)) return false;
  const { status } = err;
  return typeof status === "number" && status >= 400 && status < 500;
}
