// Opens Drizzle Studio, the database browser, on the demo database instead of your own:
//
//   npm run demo:studio
//
// It's `npm run db:studio` with DATABASE_PATH pointing at data/demo.sqlite, the file that
// `npm run demo` builds. It can stay open while the demo app runs, in a second terminal.
// Running `npm run demo` again builds a new file, so restart this afterwards to see it.

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { ROOT_DIR } from "../src/config";

// The same file as in demo.ts.
const DEMO_DB = "data/demo.sqlite";

if (!existsSync(path.join(ROOT_DIR, DEMO_DB))) {
  console.error(`There's no ${DEMO_DB} yet. Run \`npm run demo\` first to build it.`);
  process.exit(1);
}

const studio = spawn("npm run db:studio", {
  cwd: path.join(ROOT_DIR, "server"),
  shell: true,
  stdio: "inherit",
  env: { ...process.env, DATABASE_PATH: DEMO_DB },
});
// Ctrl+C reaches Drizzle Studio too, and it stops by itself. Wait for that before finishing.
process.on("SIGINT", () => {});
studio.on("exit", (code) => process.exit(code ?? 0));
