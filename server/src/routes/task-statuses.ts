import { z } from "zod";
import {
  IdParamsSchema,
  IncludeDeletedSchema,
  TaskStatusCreateSchema,
  TaskStatusDefinitionSchema,
  TaskStatusListSchema,
  TaskStatusRetireQuerySchema,
  TaskStatusUpdateSchema,
  type TaskStatusDefinition,
} from "@workhub/shared";
import type { Db } from "../db";
import { defineRoute, type ApiContext } from "../http/route";
import { nowIso } from "../lib/time";
import { logChangeOf, logUpdate, named, type LoggedField } from "../services/change-log";
import { markUndone, recordDeleted } from "../services/notifications";
import {
  createTaskStatus,
  getTaskStatus,
  listTaskStatuses,
  restoreTaskStatus,
  retireTaskStatus,
  updateTaskStatus,
} from "../services/task-statuses";
import { moveTaskToStatus } from "../services/tasks";

export function taskStatusRoutes(api: ApiContext, { db }: { db: Db }): void {
  const tag = "Task statuses";
  // Its sort order isn't logged, like moving a note: dragging the list changes several at once.
  const loggedFields: LoggedField<TaskStatusDefinition>[] = [
    { key: "label", label: "Label" },
    { key: "color", label: "Colour" },
    { key: "category", label: "Kind" },
    { key: "countsForStuck", label: "Counts for stuck" },
    { key: "isDefault", label: "Default of its kind" },
  ];
  const subject = (status: TaskStatusDefinition) => named(status.id, status.label);

  defineRoute(
    api,
    {
      method: "get",
      path: "/task-statuses",
      tag,
      summary: "List the statuses a task can have",
      description:
        "In menu order. Each status belongs to a category (todo, in_progress, waiting, done, cancelled), which is what the app's rules look at.",
      query: z.object({ includeDeleted: IncludeDeletedSchema }),
      response: TaskStatusListSchema,
    },
    ({ query }) => {
      const items = listTaskStatuses(db, { includeDeleted: query.includeDeleted === "true" });
      return { items, total: items.length };
    },
  );

  defineRoute(
    api,
    {
      method: "post",
      path: "/task-statuses",
      tag,
      summary: "Add a task status",
      body: TaskStatusCreateSchema,
      response: TaskStatusDefinitionSchema,
      status: 201,
      errors: { 409: "A status with this label, or this key, already exists." },
    },
    ({ body }) => {
      const status = createTaskStatus(db, body);
      logChangeOf("status", subject(status), `Added (${status.category})`);
      return status;
    },
  );

  defineRoute(
    api,
    {
      method: "patch",
      path: "/task-statuses/:id",
      tag,
      summary: "Rename, recolour, reorder a task status, or make it its category's default",
      description:
        "The key never changes, so tasks and integrations keep working. The category can only change while no task has ever had the status.",
      params: IdParamsSchema,
      body: TaskStatusUpdateSchema,
      response: TaskStatusDefinitionSchema,
      errors: {
        404: "The status does not exist.",
        409: "The label is taken, or the category can't change (status_used, status_is_default).",
      },
    },
    ({ params, body }) => {
      const before = getTaskStatus(db, params.id);
      const status = updateTaskStatus(db, params.id, body);
      logUpdate("status", subject(status), before, status, loggedFields);
      return status;
    },
  );

  defineRoute(
    api,
    {
      method: "delete",
      path: "/task-statuses/:id",
      tag,
      summary: "Retire a task status",
      description:
        "Nothing is removed: the status gets a deletedAt time, disappears from menus, and history keeps naming it. Tasks that have it move to moveTasksTo first. The last status of a category can't be retired, and a retired default hands its role to the next status of its category. Restore it with POST /task-statuses/{id}/restore. A notification with that path is added to the bell's list.",
      params: IdParamsSchema,
      query: TaskStatusRetireQuerySchema,
      response: TaskStatusDefinitionSchema,
      errors: {
        404: "The status does not exist.",
        409: "Tasks have it and moveTasksTo is missing (status_in_use), or it's the last of its category.",
      },
    },
    ({ params, query }) => {
      const before = nowIso();
      const status = retireTaskStatus(db, params.id, query.moveTasksTo, moveTaskToStatus);
      if (status.deletedAt && status.deletedAt >= before) {
        recordDeleted(db, {
          title: `Status "${status.label}" was retired`,
          undoPath: `/api/task-statuses/${params.id}/restore`,
        });
        const moved = query.moveTasksTo ? `, its tasks moved to ${query.moveTasksTo}` : "";
        logChangeOf("status", subject(status), `Retired${moved}`);
      }
      return status;
    },
  );

  defineRoute(
    api,
    {
      method: "post",
      path: "/task-statuses/:id/restore",
      tag,
      summary: "Restore a retired task status",
      description: "Tasks moved away when it was retired stay where they are.",
      params: IdParamsSchema,
      response: TaskStatusDefinitionSchema,
      errors: { 404: "The status does not exist.", 409: "An active status has its label." },
    },
    ({ params }) => {
      const before = nowIso();
      const status = restoreTaskStatus(db, params.id);
      markUndone(db, `/api/task-statuses/${params.id}/restore`);
      if (status.updatedAt >= before) logChangeOf("status", subject(status), "Restored");
      return status;
    },
  );
}
