import { APP_CLIENT_HEADER, type ApiError } from "@workhub/shared";

/** Thrown for any non-2xx answer. Carries the API's error code, e.g. "not_found". */
export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/**
 * Calls the API and returns the parsed JSON response.
 * Paths are relative to /api, e.g. apiFetch("/health").
 */
export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  // Marks the app's own changes, so only changes from elsewhere (claude in the terminal, a
  // script) make the server tell open pages to reload (see the terminal's "changed" message).
  headers.set(APP_CLIENT_HEADER, "web");
  if (init.body !== undefined) headers.set("Content-Type", "application/json");

  const res = await fetch(`/api${path}`, { ...init, headers });
  if (res.status === 204) return undefined as T;

  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const error = (body as ApiError | null)?.error;
    throw new ApiRequestError(
      res.status,
      error?.code ?? "http_error",
      error?.message ?? `The API answered ${res.status} ${res.statusText}`,
      error?.details,
    );
  }
  return body as T;
}

export const api = {
  get: <T>(path: string) => apiFetch<T>(path),
  post: <T>(path: string, body: unknown) =>
    apiFetch<T>(path, { method: "POST", body: JSON.stringify(body) }),
  patch: <T>(path: string, body: unknown) =>
    apiFetch<T>(path, { method: "PATCH", body: JSON.stringify(body) }),
  delete: <T = void>(path: string) => apiFetch<T>(path, { method: "DELETE" }),
};

/**
 * How long the short lists behind pickers and filters (clients, projects, groups, tags) count as
 * fresh. They rarely change, and when you change them here, useApiMutation reloads them at once.
 * Without it, every task you open asks for all of them again: harmless, but each one is a
 * request (usually a 304 Not Modified) in the server log.
 */
export const LIST_STALE_TIME = 60_000;
