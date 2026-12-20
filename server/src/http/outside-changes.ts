import type { RequestHandler } from "express";
import { APP_CLIENT_HEADER } from "@workhub/shared";

/**
 * Calls onChange after each change made through the API by something other than the web app,
 * such as claude in the terminal or a script. The web app marks its own requests with a header,
 * and reloads its data by itself after its own changes.
 */
export function outsideChanges(onChange: () => void): RequestHandler {
  return (req, res, next) => {
    const change = !["GET", "HEAD", "OPTIONS"].includes(req.method);
    if (change && !req.get(APP_CLIENT_HEADER)) {
      res.on("finish", () => {
        if (res.statusCode < 400) onChange();
      });
    }
    next();
  };
}
