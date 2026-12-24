import type { Task } from "@workhub/shared";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { BatchActions } from "./BatchActions";
import { TaskSelectionContext, type TaskSelection } from "./selection";

type Selected = ReadonlyMap<number, Task>;

/**
 * A list whose tasks can be selected: each row starts with a checkbox, and once one is ticked a
 * box at the bottom of the window does something with all of them (BatchActions). It comes after the
 * list, so showing it never moves the rows. `tasks` are the rows on screen, without the subtasks unfolded under them, which can be selected too.
 */
export function SelectableTasks({ tasks, children }: { tasks: Task[]; children: ReactNode }) {
  const [selected, setSelected] = useState<Selected>(new Map());

  // A task that left the list (a filter, a folded section) isn't selected any more: a batch action
  // must never change a task that can't be seen.
  const shown = new Set(tasks.map((task) => task.id));
  const kept = [...selected.values()].filter(
    (task) => shown.has(task.id) || (task.parentId !== null && shown.has(task.parentId)),
  );
  if (kept.length !== selected.size) setSelected(byId(kept));

  const toggle = useCallback(
    (task: Task, on: boolean) =>
      setSelected((current) => {
        const next = new Map(current);
        if (on) next.set(task.id, task);
        else next.delete(task.id);
        return next;
      }),
    [],
  );
  const refresh = useCallback(
    (task: Task) =>
      setSelected((current) =>
        current.has(task.id) && current.get(task.id) !== task
          ? new Map(current).set(task.id, task)
          : current,
      ),
    [],
  );
  const selection = useMemo<TaskSelection>(
    () => ({ has: (id) => selected.has(id), toggle, refresh }),
    [selected, toggle, refresh],
  );

  return (
    <TaskSelectionContext value={selection}>
      {children}
      {kept.length > 0 && (
        <BatchActions
          tasks={kept}
          onSelectAll={
            tasks.every((task) => selected.has(task.id))
              ? undefined
              : () => setSelected(byId([...kept, ...tasks]))
          }
          onClear={() => setSelected(new Map())}
        />
      )}
    </TaskSelectionContext>
  );
}

const byId = (tasks: Task[]): Selected => new Map(tasks.map((task) => [task.id, task]));
