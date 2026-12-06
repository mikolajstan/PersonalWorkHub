import { existsSync } from "node:fs";
import path from "node:path";
import express, { type Express } from "express";

/**
 * Serves the built web app (web/dist, created by `npm run build`), so a single server
 * runs the whole thing. During development Vite serves the web app instead, with live reload.
 * Returns false when there is no build to serve.
 */
export function serveWebApp(app: Express, distDir: string): boolean {
  const indexHtml = path.join(distDir, "index.html");
  if (!existsSync(indexHtml)) return false;

  app.use(express.static(distDir));
  // Pages like /tasks or /clients/3 don't exist as files: React Router draws them in the
  // browser. Answer every other GET with index.html and let the web app take it from there.
  app.get("/{*page}", (_req, res) => {
    res.sendFile(indexHtml);
  });
  return true;
}

/**
 * During development, sends page requests to the Vite dev server. Without this, a tab left open
 * on this port (from `npm start`) would get the last build from web/dist: older web app code
 * talking to the newer API, which is confusing to test.
 */
export function redirectToDevServer(app: Express, port: number): void {
  app.get("/{*page}", (req, res) => {
    res.redirect(`${req.protocol}://${req.hostname}:${port}${req.originalUrl}`);
  });
}
