import type { TaskCreate } from "@workhub/shared";
import { useCallback } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router";

/**
 * What a task made with the New task button starts with, e.g. the client whose page you're on.
 * With a `parentId` the panel adds a subtask of that task. With `myDay`, the task starts on My day
 * (the My day page's button).
 * A `title` fills the title in.
 */
export type NewTaskDefaults = Pick<TaskCreate, "clientId" | "projectId" | "parentId" | "myDay"> & {
  /** Typed already, e.g. in the command bar. */
  title?: string;
};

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
 *
 * A subtask opened from its parent's panel remembers that parent (in the browser history's state,
 * not the address), so closing it (Escape, a click outside, the ×) goes back to the parent's
 * panel, one step back in the history, rather than to the list.
 */
export function useOpenTask() {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const backTo = (location.state as OpenTaskState | null)?.backTo ?? null;
  const value = params.get("task");
  const openTaskId = value && /^\d+$/.test(value) ? Number(value) : null;
  const isNewTask = value === "new";

  const show = useCallback(
    (task: string | null, options: { replace?: boolean; state?: OpenTaskState } = {}) =>
      setParams((current) => {
        const next = new URLSearchParams(current);
        if (task === null) next.delete("task");
        else next.set("task", task);
        return next;
      }, options),
    [setParams],
  );

  /**
   * `replace` swaps the address instead of adding a step, e.g. from the new task to the task.
   * `backTo` is the task whose panel this one was opened from, to go back to when it closes.
   */
  const openTask = useCallback(
    (id: number, options: { replace?: boolean; backTo?: number } = {}) =>
      show(String(id), {
        replace: options.replace,
        state: options.backTo ? { backTo: options.backTo } : undefined,
      }),
    [show],
  );

  const openNewTask = useCallback(
    (defaults: NewTaskDefaults = {}) => {
      newTaskDefaults = defaults;
      show("new");
    },
    [show],
  );

  /**
   * Closes the panel, or goes back to the panel it was opened from. That panel is the previous
   * step in the history, so going back keeps the browser's Back and Forward in step.
   */
  const closeTask = useCallback(
    (options?: { replace?: boolean }) => {
      if (backTo !== null && !options?.replace) void navigate(-1);
      else show(null, options);
    },
    [backTo, navigate, show],
  );

  return { openTaskId, isNewTask, openTask, openNewTask, closeTask, backTo };
}

/** What the history entry of an open task remembers besides the address. */
interface OpenTaskState {
  /** The task whose panel this one was opened from. */
  backTo?: number;
}
