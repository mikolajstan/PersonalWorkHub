import type { RequestHandler } from "express";

/** Prints one line per API request, e.g. "GET /api/health 200 (1.2 ms)". */
export const requestLog: RequestHandler = (req, res, next) => {
  // The docs page loads a handful of script and style files; they'd only add noise.
  if (req.originalUrl.startsWith("/api/docs")) return next();

  const started = performance.now();
  res.on("finish", () => {
    const ms = (performance.now() - started).toFixed(1);
    console.log(`${req.method} ${req.originalUrl} ${res.statusCode} (${ms} ms)`);
  });
  next();
};
