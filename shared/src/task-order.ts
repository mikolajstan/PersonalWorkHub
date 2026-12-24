import type { TaskPriority } from "./domain";
import type { TaskSort, TaskView } from "./tasks";

// The order set by dragging a task in a list (POST /api/tasks/order). Lists sort by priority, then
// due date, then that order, so a dragged task can only move among the tasks with the same
// priority and due date as its own: its place.

/** The sort a view uses when none is asked for: finished tasks latest first, others "smart". */
export const defaultTaskSort = (view: TaskView = "open"): TaskSort =>
  view === "done" || view === "cancelled" || view === "closed" ? "ended" : "smart";

/** The parts of a task that say where it may go. */
export interface OrderableTask {
  id: number;
  parentId: number | null;
  effectivePriority: TaskPriority;
  effectiveDueDate: string | null;
}

export interface TaskMove<T> {
  /** The list after the move. */
  tasks: T[];
  /** The top-level tasks of its place in their new order, for the API. Empty: nothing moved. */
  ids: number[];
  /** It was dropped beyond its place, so it stopped at the place's edge: "up" or "down". */
  stopped: "up" | "down" | null;
}

/**
 * Moves the task at `from` to `to` in a list sorted by priority and due date (one section of
 * it), but no further than the tasks with the same priority and due date: dropped above a more
 * urgent task or one due sooner, it lands just below it, and the other way round.
 */
export function moveTask<T extends OrderableTask>(
  tasks: readonly T[],
  from: number,
  to: number,
): TaskMove<T> {
  const moved = tasks[from]!;
  const samePlace = (task: T) =>
    task.effectivePriority === moved.effectivePriority &&
    task.effectiveDueDate === moved.effectiveDueDate;
  // The list is sorted, so the tasks of its place are next to each other.
  const first = tasks.findIndex(samePlace);
  const last = tasks.findLastIndex(samePlace);
  const target = Math.min(Math.max(to, first), last);
  const stopped = to < first ? "up" : to > last ? "down" : null;
  if (target === from) return { tasks: [...tasks], ids: [], stopped };

  const result = [...tasks];
  result.splice(from, 1);
  result.splice(target, 0, moved);
  const ids = result
    .slice(first, last + 1)
    .filter((task) => task.parentId === null)
    .map((task) => task.id);
  return { tasks: result, ids, stopped };
}
