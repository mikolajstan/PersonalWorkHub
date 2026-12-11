import type { TaskCreate } from "@workhub/shared";
import { useCallback } from "react";
import { useSearchParams } from "react-router";

/**
 * What a task made with the New task button starts with, e.g. the client whose page you're on.
 * With a `parentId` the panel adds a subtask of that task.
 */
export type NewTaskDefaults = Pick<TaskCreate, "clientId" | "projectId" | "parentId">;

/**
 * The defaults for the New task panel. They're kept here rather than in the address, so the
 * address stays short; after a reload the panel simply starts without them.
 */
let newTaskDefaults: NewTaskDefaults = {};
export const getNewTaskDefaults = () => newTaskDefaults;

/**
 * The open task lives in the address bar (?task=12), so a task can be linked to, and the
 * browser's back button closes it. Any page can open a task this way. ?task=new opens the
 * panel for a new task instead.
 */
export function useOpenTask() {
  const [params, setParams] = useSearchParams();
  const value = params.get("task");
  const openTaskId = value && /^\d+$/.test(value) ? Number(value) : null;
  const isNewTask = value === "new";

  const show = useCallback(
    (task: string | null, options: { replace?: boolean } = {}) =>
      setParams((current) => {
        const next = new URLSearchParams(current);
        if (task === null) next.delete("task");
        else next.set("task", task);
        return next;
      }, options),
    [setParams],
  );

  /** `replace` swaps the address instead of adding a step, e.g. from the new task to the task. */
  const openTask = useCallback(
    (id: number, options?: { replace?: boolean }) => show(String(id), options),
    [show],
  );

  const openNewTask = useCallback(
    (defaults: NewTaskDefaults = {}) => {
      newTaskDefaults = defaults;
      show("new");
    },
    [show],
  );

  const closeTask = useCallback((options?: { replace?: boolean }) => show(null, options), [show]);

  return { openTaskId, isNewTask, openTask, openNewTask, closeTask };
}
