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
  const allowed = allowedNames(extraHosts);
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

/**
 * For the MCP endpoint: refuses requests made by a web page from somewhere else.
 *
 * Why: the Host check can't tell them apart, as such a page asks for localhost too. A browser
 * adds the page's address as the Origin header, so a web page open in your browser can't call
 * the tools. Programs such as claude don't send one, and pass.
 */
export function originCheck(extraHosts: readonly string[]): RequestHandler {
  const allowed = allowedNames(extraHosts);
  const allowAll = allowed.has("*");

  return (req, res, next) => {
    const origin = req.headers.origin;
    if (allowAll || origin === undefined) return next();
    // "null" (a sandboxed page or a file) isn't an address, so it's refused.
    const host = URL.canParse(origin) ? new URL(origin).hostname : "";
    if (allowed.has(host)) return next();
    sendError(res, 403, "origin_not_allowed", `Requests from "${origin}" are not allowed.`);
  };
}

/** The names this computer goes by, plus those from ALLOWED_HOSTS. */
function allowedNames(extraHosts: readonly string[]): Set<string> {
  return new Set(["localhost", "127.0.0.1", "[::1]", ...extraHosts.map((h) => h.toLowerCase())]);
}
