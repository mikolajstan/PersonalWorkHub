import {
  ChecklistItemCreateSchema,
  ChecklistItemSchema,
  ChecklistItemUpdateSchema,
  IdParamsSchema,
  TaskCreateSchema,
  TaskDetailSchema,
  TaskListQuerySchema,
  TaskListSchema,
  TaskUpdateSchema,
} from "@workhub/shared";
import type { Db } from "../db";
import { defineRoute, type ApiContext } from "../http/route";
import { addChecklistItem, deleteChecklistItem, updateChecklistItem } from "../services/checklist";
import { createTask, getTask, listTasks, updateTask } from "../services/tasks";

const bodyErrors = {
  400: "Invalid input, or the client, project or parent can't be used (see the error code).",
};

export function taskRoutes(api: ApiContext, { db }: { db: Db }): void {
  const tag = "Tasks";

  defineRoute(
    api,
    {
      method: "get",
      path: "/tasks",
      tag,
      summary: "List tasks",
      description: "Top-level tasks matching the filters. Without a view, open tasks are listed.",
      query: TaskListQuerySchema,
      response: TaskListSchema,
    },
    ({ query }) => listTasks(db, query),
  );

  defineRoute(
    api,
    {
      method: "post",
      path: "/tasks",
      tag,
      summary: "Create a task",
      description:
        "Only the title is required. The server records the created, started and ended times itself.",
      body: TaskCreateSchema,
      response: TaskDetailSchema,
      status: 201,
      errors: bodyErrors,
    },
    ({ body }) => createTask(db, body),
  );

  defineRoute(
    api,
    {
      method: "get",
      path: "/tasks/:id",
      tag,
      summary: "Get one task with its checklist, subtasks and history",
      params: IdParamsSchema,
      response: TaskDetailSchema,
      errors: { 404: "The task does not exist." },
    },
    ({ params }) => getTask(db, params.id),
  );

  defineRoute(
    api,
    {
      method: "patch",
      path: "/tasks/:id",
      tag,
      summary: "Update a task",
      description:
        "Only the fields you send change. Changing the status records it in the history and updates startedAt and endedAt. Tasks are never deleted: set the status to cancelled.",
      params: IdParamsSchema,
      body: TaskUpdateSchema,
      response: TaskDetailSchema,
      errors: { ...bodyErrors, 404: "The task does not exist." },
    },
    ({ params, body }) => updateTask(db, params.id, body),
  );

  // ---- Checklist ----

  defineRoute(
    api,
    {
      method: "post",
      path: "/tasks/:id/checklist",
      tag: "Checklist",
      summary: "Add a line to a task's checklist",
      params: IdParamsSchema,
      body: ChecklistItemCreateSchema,
      response: ChecklistItemSchema,
      status: 201,
      errors: { 404: "The task does not exist." },
    },
    ({ params, body }) => addChecklistItem(db, params.id, body),
  );

  defineRoute(
    api,
    {
      method: "patch",
      path: "/checklist-items/:id",
      tag: "Checklist",
      summary: "Edit, tick or move a checklist line",
      params: IdParamsSchema,
      body: ChecklistItemUpdateSchema,
      response: ChecklistItemSchema,
      errors: { 404: "The checklist line does not exist." },
    },
    ({ params, body }) => updateChecklistItem(db, params.id, body),
  );

  defineRoute(
    api,
    {
      method: "delete",
      path: "/checklist-items/:id",
      tag: "Checklist",
      summary: "Remove a checklist line",
      description:
        "Checklist lines are content, like text in the notes, so they are really removed.",
      params: IdParamsSchema,
      errors: { 404: "The checklist line does not exist." },
    },
    ({ params }) => deleteChecklistItem(db, params.id),
  );
}
