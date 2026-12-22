import { z } from "zod";
import { TASK_PRIORITIES, type TaskStatusDefinition } from "@workhub/shared";
import type { Db } from "../db";
import { badRequest } from "../services/errors";
import { listTaskStatuses } from "../services/task-statuses";
import { getTask } from "../services/tasks";

// What both the read and the write tools use.

// The tools' inputs are written out here rather than taken whole from the API's schemas: those
// name their parts ($ref), which not every AI app can follow.
export const id = z.number().int().positive();
export const taskId = id.describe("The task's number, e.g. 42 for #42.");
export const priority = z.enum(TASK_PRIORITIES);

export interface Statuses {
  /** "todo ("To do"), …", for descriptions and errors. */
  list: string;
  /** The key of the status with this key or label, whatever the letter case. */
  key: (sent: string) => string;
  label: (key: string) => string;
}

/** The statuses as they are now; Settings can add and rename them. */
export function readStatuses(db: Db): Statuses {
  const all: TaskStatusDefinition[] = listTaskStatuses(db, { includeDeleted: true });
  const inUse = all.filter((status) => !status.deletedAt);
  const list = inUse.map((status) => `${status.key} ("${status.label}")`).join(", ");
  return {
    list,
    key: (sent) => {
      const word = sent.trim().toLowerCase();
      const found =
        inUse.find((status) => status.key === word) ??
        inUse.find((status) => status.label.toLowerCase() === word);
      if (!found) {
        badRequest("unknown_status", `There's no status "${sent}". The statuses are: ${list}.`);
      }
      return found.key;
    },
    label: (key) => all.find((status) => status.key === key)?.label ?? key,
  };
}

/**
 * Added to answers about a task that isn't marked for agents. Nothing is blocked: the user may
 * well have asked for this task, which only the agent knows.
 */
export function reminderFor(db: Db, task: number | { agentAllowed: boolean }) {
  const { agentAllowed } = typeof task === "number" ? getTask(db, task) : task;
  return agentAllowed
    ? {}
    : {
        reminder:
          'This task is not marked "An agent can do this". Work on it only if the user asked for this task; otherwise tell them.',
      };
}
