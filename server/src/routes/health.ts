import { sql } from "drizzle-orm";
import { HealthSchema } from "@workhub/shared";
import type { DatabaseName } from "../config";
import type { Db } from "../db";
import { defineRoute, type ApiContext } from "../http/route";

export function healthRoutes(
  api: ApiContext,
  deps: { db: Db; version: string; database: DatabaseName },
): void {
  defineRoute(
    api,
    {
      method: "get",
      path: "/health",
      tag: "System",
      summary: "Check that the API and its database are working",
      response: HealthSchema,
    },
    () => {
      deps.db.get(sql`select 1`); // throws, and so answers 500, if the database is unusable
      return {
        status: "ok" as const,
        version: deps.version,
        database: deps.database,
        time: new Date().toISOString(),
      };
    },
  );
}
