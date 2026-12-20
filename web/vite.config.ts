import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));
// The app's version, as the server reads it too: the page compares the two (layout/ApiStatus).
const { version } = JSON.parse(readFileSync(`${repoRoot}/package.json`, "utf8")) as {
  version: string;
};

export default defineConfig(({ mode }) => {
  // Read the same .env file as the API server, so a custom DEV_PORT works for both.
  const env = loadEnv(mode, repoRoot, "");
  const apiPort = env.DEV_PORT || "4320";

  return {
    plugins: [react()],
    define: { __APP_VERSION__: JSON.stringify(version) },
    build: {
      // Vite warns above 500 kB, a limit meant for sites loaded over the internet. This app
      // loads from your own computer, so one ~1 MB file (mostly React, React Router and
      // Mantine; about 300 kB compressed) is fine. Splitting it per page would only matter
      // once the app is hosted, and even then only on the first visit.
      chunkSizeWarningLimit: 1500,
    },
    server: {
      port: 5310,
      // In development the page comes from Vite (port 5310) and the data from the API server
      // (port 4320, so it can run next to npm start on 4310). Vite forwards every /api request to the API server, so the browser only
      // ever talks to one address, exactly like in production. That includes the terminal's
      // WebSocket (/api/terminal), hence ws.
      proxy: {
        "/api": { target: `http://127.0.0.1:${apiPort}`, ws: true },
      },
    },
  };
});
