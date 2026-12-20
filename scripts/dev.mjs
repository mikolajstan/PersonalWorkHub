// npm run dev: the API and the web app side by side, with live reload, on the dev database
// (data/workhub-dev.sqlite). Development never opens the live database (data/workhub.sqlite):
// data only goes from live to dev, never back.
//
//   npm run dev                  the dev database as it is (made from the live one the first time)
//   npm run dev --db=prod        first a fresh copy of the live data into the dev database
//   npm run dev -- --db=prod     the same, for npm versions that warn about the form above
//
// npm hands "--db=prod" to this script as the variable npm_config_db; after "--" it comes as an
// argument.
import { spawn, spawnSync } from "node:child_process";

const fromArgs = process.argv
  .slice(2)
  .find((arg) => arg.startsWith("--db="))
  ?.slice("--db=".length);
const choice = (fromArgs ?? process.env.npm_config_db ?? "dev").toLowerCase();
if (!["dev", "prod", "live"].includes(choice)) {
  console.error(`--db must be dev or prod, got "${choice}".`);
  process.exit(1);
}

if (choice !== "dev") {
  const copy = spawnSync("npm run db:copy-live --silent", { stdio: "inherit", shell: true });
  if (copy.status !== 0) process.exit(copy.status ?? 1);
}

const command =
  'concurrently --names api,web --prefix-colors blue,magenta --kill-others-on-fail "npm run dev -w @workhub/server" "npm run dev -w @workhub/web"';
const child = spawn(command, { stdio: "inherit", shell: true });

// Ctrl+C reaches every program in the terminal: let them stop, then stop with them.
process.on("SIGINT", () => {});
process.on("SIGTERM", () => child.kill("SIGTERM"));
child.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
