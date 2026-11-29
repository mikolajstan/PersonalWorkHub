import { DashboardQuerySchema, DashboardSchema } from "@workhub/shared";
import type { Db } from "../db";
import { defineRoute, type ApiContext } from "../http/route";
import { getDashboard } from "../services/dashboard";

export function dashboardRoutes(api: ApiContext, { db }: { db: Db }): void {
  defineRoute(
    api,
    {
      method: "get",
      path: "/dashboard",
      tag: "Dashboard",
      summary: "Numbers for the dashboard",
      description:
        "Tasks finished per week and group, open tasks per client, how long tasks take from start to Done, and the tasks stuck the longest.",
      query: DashboardQuerySchema,
      response: DashboardSchema,
    },
    ({ query }) => getDashboard(db, query),
  );
}
