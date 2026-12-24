import type { Task } from "@workhub/shared";
import { createContext, useContext } from "react";

export interface TaskSelection {
  has: (id: number) => boolean;
  toggle: (task: Task, selected: boolean) => void;
  /** A selected task as it is now, after a change: the batch actions look at its status. */
  refresh: (task: Task) => void;
}

/** Set by SelectableTasks around a list whose tasks can be selected; null anywhere else. */
export const TaskSelectionContext = createContext<TaskSelection | null>(null);
export const useTaskSelection = () => useContext(TaskSelectionContext);
