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
  // For the request log (request-log.ts), which says why a request was refused.
  res.locals.apiError = body.error;
  res.status(status).json(body);
}

/** "Invalid request body" alone says little: add each problem the validation found. */
export function withDetails(message: string, details: unknown): string {
  if (!Array.isArray(details)) return message;
  const problems = details
    .map((detail: { path?: string; message?: string }) =>
      detail.path ? `${detail.path}: ${detail.message}` : detail.message,
    )
    .filter(Boolean);
  return problems.length > 0 ? `${message}. ${problems.join("; ")}` : message;
}

/** Answers any /api request that no route matched. */
export const apiNotFound: RequestHandler = (req, res) => {
  sendError(res, 404, "not_found", `No API route for ${req.method} ${req.originalUrl}`);
};

/** What an error turns into: the status and the body's fields. */
export function describeError(err: unknown): {
  status: number;
  code: string;
  message: string;
  details?: unknown;
} {
  if (err instanceof HttpError) {
    return { status: err.status, code: err.code, message: err.message, details: err.details };
  }

  // express.json() reports malformed or oversized bodies as errors with a 4xx status and a type.
  if (isClientError(err)) {
    const code =
      err.type === "entity.parse.failed"
        ? "invalid_json"
        : err.type === "entity.too.large"
          ? "payload_too_large"
          : "bad_request";
    return { status: err.status, code, message: err.message };
  }

  return {
    status: 500,
    code: "internal_error",
    message: "Something went wrong on the server. See the server log.",
  };
}

/** The last middleware: turns every error into the standard JSON error shape. */
export const errorHandler: ErrorRequestHandler = (err: unknown, req, res, next) => {
  if (res.headersSent) return next(err);
  const { status, code, message, details } = describeError(err);
  if (status >= 500)
    logError("request", `Unexpected error in ${req.method} ${req.originalUrl}:`, err);
  sendError(res, status, code, message, details);
};

function isClientError(err: unknown): err is { status: number; type?: string; message: string } {
  if (typeof err !== "object" || err === null || !("status" in err)) return false;
  const { status } = err;
  return typeof status === "number" && status >= 400 && status < 500;
}
