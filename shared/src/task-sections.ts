import {
  isClosedCategory,
  TASK_PRIORITIES,
  TASK_PRIORITY_LABELS,
  type StatusCategory,
  type TaskPriority,
  type TaskStatus,
} from "./domain";
import type { Task } from "./tasks";

/** The ways a task list can be split into sections, each under its own header. */
export const TASK_GROUPINGS = ["priority", "due", "client", "project", "status", "none"] as const;
export type TaskGrouping = (typeof TASK_GROUPINGS)[number];

export const TASK_GROUPING_LABELS: Record<TaskGrouping, string> = {
  priority: "Priority",
  due: "Due date",
  client: "Client",
  project: "Project",
  status: "Status",
  none: "Nothing",
};

/** The parts of a task that grouping looks at. */
export type GroupableTask = Pick<
  Task,
  | "status"
  | "statusCategory"
  | "effectivePriority"
  | "effectiveDueDate"
  | "clientId"
  | "clientName"
  | "groupId"
  | "projectId"
  | "projectName"
>;

export interface TaskSection<T> {
  /** Stays the same while the list changes, e.g. "priority:high" or "client:12". */
  key: string;
  /** The header, e.g. "High", "Next 7 days" or "Acme · Website". Empty when not grouped. */
  label: string;
  /** For priority and status sections, so the header can show their colour. */
  priority?: TaskPriority;
  status?: TaskStatus;
  /** For client and project sections: the client's group, so the header can show its colour. */
  groupId?: number | null;
  /** For due date sections: true for Overdue, which the header shows in red. */
  late?: boolean;
  tasks: T[];
}

export interface GroupingOptions {
  /** Today's date where you are, "YYYY-MM-DD". Due date sections count from it. */
  today: string;
  /** Group ids in the order Settings gives them. Client and project sections follow it. */
  groupOrder?: readonly number[];
  /** The statuses as Settings lists them, for status sections' labels and order. */
  statuses?: readonly { key: string; label: string; position: number }[];
}

/** Status categories in the order their sections appear: what's moving first. */
const CATEGORY_ORDER: readonly StatusCategory[] = [
  "in_progress",
  "waiting",
  "todo",
  "done",
  "cancelled",
];

/** "2026-12-07" plus 7 days. Dates are plain calendar days, so this works in UTC. */
function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Splits a list into sections, keeping the list's own order inside each section. Sections come
 * in a fixed order (High before Low, Overdue before Today) or, for clients and projects, in the
 * order of their groups and then by name. Empty sections are left out.
 */
export function groupTasks<T extends GroupableTask>(
  tasks: readonly T[],
  by: TaskGrouping,
  { today, groupOrder = [], statuses = [] }: GroupingOptions,
): TaskSection<T>[] {
  if (by === "none") return tasks.length ? [{ key: "all", label: "", tasks: [...tasks] }] : [];

  const sections = new Map<string, TaskSection<T>>();
  // How sections sort among themselves; for fixed orders it's just a number.
  const sortKeys = new Map<string, (string | number)[]>();
  const add = (task: T, section: Omit<TaskSection<T>, "tasks">, sortKey: (string | number)[]) => {
    const existing = sections.get(section.key);
    if (existing) existing.tasks.push(task);
    else {
      sections.set(section.key, { ...section, tasks: [task] });
      sortKeys.set(section.key, sortKey);
    }
  };
  const groupRank = (groupId: number | null) => {
    const index = groupId === null ? -1 : groupOrder.indexOf(groupId);
    return index === -1 ? groupOrder.length : index;
  };
  const nextWeek = addDays(today, 7);

  for (const task of tasks) {
    switch (by) {
      case "priority": {
        const priority = task.effectivePriority;
        const rank = TASK_PRIORITIES.length - 1 - TASK_PRIORITIES.indexOf(priority);
        const label = priority === "none" ? "No priority" : TASK_PRIORITY_LABELS[priority];
        add(task, { key: `priority:${priority}`, label, priority }, [rank]);
        break;
      }
      case "status": {
        // By category (what's moving first), then in the order Settings lists the statuses.
        const { status, statusCategory } = task;
        const known = statuses.find((s) => s.key === status);
        add(task, { key: `status:${status}`, label: known?.label ?? status, status }, [
          CATEGORY_ORDER.indexOf(statusCategory),
          known?.position ?? 0,
          status,
        ]);
        break;
      }
      case "due": {
        const due = task.effectiveDueDate;
        const closed = isClosedCategory(task.statusCategory);
        if (due === null) add(task, { key: "due:none", label: "No due date" }, [5]);
        else if (due < today && closed) add(task, { key: "due:earlier", label: "Earlier" }, [1]);
        else if (due < today) add(task, { key: "due:overdue", label: "Overdue", late: true }, [0]);
        else if (due === today) add(task, { key: "due:today", label: "Today" }, [2]);
        else if (due <= nextWeek) add(task, { key: "due:week", label: "Next 7 days" }, [3]);
        else add(task, { key: "due:later", label: "Later" }, [4]);
        break;
      }
      case "client":
      case "project": {
        if (task.clientId === null) {
          add(task, { key: "client:none", label: "No client", groupId: null }, [1, 0, "", ""]);
          break;
        }
        const client = task.clientName ?? `Client ${task.clientId}`;
        const order = [0, groupRank(task.groupId), client.toLocaleLowerCase(), task.clientId];
        if (by === "client") {
          add(
            task,
            { key: `client:${task.clientId}`, label: client, groupId: task.groupId },
            order,
          );
        } else {
          const project = task.projectId === null ? "No project" : (task.projectName ?? "");
          // "No project" comes after the client's projects.
          const projectOrder = task.projectId === null ? [1, ""] : [0, project.toLocaleLowerCase()];
          add(
            task,
            {
              key: `project:${task.clientId}:${task.projectId ?? "none"}`,
              label: `${client} · ${project}`,
              groupId: task.groupId,
            },
            [...order, ...projectOrder],
          );
        }
        break;
      }
    }
  }

  const compare = (a: (string | number)[], b: (string | number)[]) => {
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      const x = a[i] ?? "";
      const y = b[i] ?? "";
      if (x === y) continue;
      if (typeof x === "number" && typeof y === "number") return x - y;
      return String(x).localeCompare(String(y));
    }
    return 0;
  };
  return [...sections.values()].sort((a, b) => compare(sortKeys.get(a.key)!, sortKeys.get(b.key)!));
}
