import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));

export default defineConfig(({ mode }) => {
  // Read the same .env file as the API server, so a custom PORT works for both.
  const env = loadEnv(mode, repoRoot, "");
  const apiPort = env.PORT || "4310";

  return {
    plugins: [react()],
    build: {
      // Vite warns above 500 kB, a limit meant for sites loaded over the internet. This app
      // loads from your own computer, so React + Mantine in one ~520 kB file is fine.
      chunkSizeWarningLimit: 1000,
    },
    server: {
      port: 5310,
      // In development the page comes from Vite (port 5310) and the data from the API server
      // (port 4310). Vite forwards every /api request to the API server, so the browser only
      // ever talks to one address, exactly like in production.
      proxy: {
        "/api": `http://127.0.0.1:${apiPort}`,
      },
    },
  };
});
