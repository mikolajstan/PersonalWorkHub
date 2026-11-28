// Configuration for drizzle-kit, the command-line tool that turns src/db/schema.ts into
// SQL migration files (npm run db:generate) and opens a database browser (npm run db:studio).
import path from "node:path";
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "sqlite",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    // drizzle-kit runs from the server folder, so ".." is the repository root.
    url: path.resolve("..", process.env.DATABASE_PATH ?? "data/workhub.sqlite"),
  },
});
