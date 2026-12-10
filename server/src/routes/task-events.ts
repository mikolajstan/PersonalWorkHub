import { TaskActivityListSchema, TaskActivityQuerySchema } from "@workhub/shared";
import type { Db } from "../db";
import { defineRoute, type ApiContext } from "../http/route";
import { listTaskActivity } from "../services/task-events";

export function taskEventRoutes(api: ApiContext, { db }: { db: Db }): void {
  defineRoute(
    api,
    {
      method: "get",
      path: "/task-events",
      tag: "Tasks",
      summary: "List the latest changes to tasks",
      description:
        "Every change to a task, newest first, with the task's title: status changes, corrected dates, changed fields, tags, notes, checklist steps and subtasks. Each is also in the task's history (GET /tasks/{id}) and in the server log. For the next page, send the id of the last entry as beforeId.",
      query: TaskActivityQuerySchema,
      response: TaskActivityListSchema,
    },
    ({ query }) => listTaskActivity(db, query),
  );
}
