import type { RequestHandler } from "express";
import { sendError } from "./errors";

/**
 * Only answer requests addressed to this computer by a name we expect.
 *
 * Why: the app has no login, and it's only meant to be reachable from this computer.
 * Binding to 127.0.0.1 stops other machines from connecting, but a malicious web page
 * open in your browser could still try "DNS rebinding": pointing a domain it owns at
 * 127.0.0.1 so its scripts can read your tasks. The browser always sends that domain in
 * the Host header, so rejecting unknown hosts blocks the trick.
 *
 * Extra names (e.g. your computer's name on the local network) can be allowed with
 * ALLOWED_HOSTS in .env. "*" turns the check off; only do that once the app has a login.
 */
export function hostCheck(extraHosts: readonly string[]): RequestHandler {
  const allowed = new Set([
    "localhost",
    "127.0.0.1",
    "[::1]",
    ...extraHosts.map((host) => host.toLowerCase()),
  ]);
  const allowAll = allowed.has("*");

  return (req, res, next) => {
    // "localhost:4310" -> "localhost", "[::1]:4310" -> "[::1]"
    const host = (req.headers.host ?? "").toLowerCase().replace(/:\d+$/, "");
    if (allowAll || allowed.has(host)) return next();
    sendError(
      res,
      403,
      "host_not_allowed",
      `Requests for host "${host}" are not allowed. Add it to ALLOWED_HOSTS in .env if you meant to use it.`,
    );
  };
}
