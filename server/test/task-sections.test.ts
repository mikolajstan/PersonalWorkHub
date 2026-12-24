import { groupTasks, type GroupableTask } from "@workhub/shared";
import { describe, expect, it } from "vitest";

const base: GroupableTask = {
  status: "todo",
  statusCategory: "todo",
  effectivePriority: "none",
  effectiveDueDate: null,
  clientId: null,
  clientName: null,
  groupId: null,
  projectId: null,
  projectName: null,
};
const task = (title: string, fields: Partial<GroupableTask> = {}) => ({
  ...base,
  ...fields,
  title,
});
const today = "2026-12-07";
const labels = (sections: { label: string; tasks: { title: string }[] }[]) =>
  sections.map((s) => [s.label, s.tasks.map((t) => t.title)]);

describe("grouping a task list", () => {
  it("by priority, using the most urgent open subtask, and keeps the list's order", () => {
    const tasks = [
      task("A", { effectivePriority: "high" }),
      task("B"),
      task("C", { effectivePriority: "low" }),
      task("D", { effectivePriority: "high" }),
    ];
    expect(labels(groupTasks(tasks, "priority", { today }))).toEqual([
      ["High", ["A", "D"]],
      ["Low", ["C"]],
      ["No priority", ["B"]],
    ]);
  });

  it("by due date, with past done tasks under Earlier instead of Overdue", () => {
    const tasks = [
      task("Later", { effectiveDueDate: "2026-12-30" }),
      task("Undated"),
      task("Late", { effectiveDueDate: "2026-12-01" }),
      task("Finished late", {
        effectiveDueDate: "2026-12-01",
        status: "done",
        statusCategory: "done",
      }),
      task("Now", { effectiveDueDate: today }),
      task("Soon", { effectiveDueDate: "2026-12-14" }),
    ];
    const sections = groupTasks(tasks, "due", { today });
    expect(labels(sections)).toEqual([
      ["Overdue", ["Late"]],
      ["Earlier", ["Finished late"]],
      ["Today", ["Now"]],
      ["Next 7 days", ["Soon"]],
      ["Later", ["Later"]],
      ["No due date", ["Undated"]],
    ]);
    expect(sections[0]!.late).toBe(true);
  });

  it("by client and by project, in group order, then by name, with no client last", () => {
    const netivo = { groupId: 2 };
    const mine = { groupId: 1 };
    const tasks = [
      task("Loose"),
      task("Shop", {
        ...netivo,
        clientId: 5,
        clientName: "Stalmet",
        projectId: 9,
        projectName: "Shop",
      }),
      task("Bakery", { ...mine, clientId: 7, clientName: "Bakery" }),
      task("Dental", { ...netivo, clientId: 6, clientName: "Kowalski Dental" }),
      task("Stalmet misc", { ...netivo, clientId: 5, clientName: "Stalmet" }),
    ];
    expect(labels(groupTasks(tasks, "client", { today, groupOrder: [2, 1] }))).toEqual([
      ["Kowalski Dental", ["Dental"]],
      ["Stalmet", ["Shop", "Stalmet misc"]],
      ["Bakery", ["Bakery"]],
      ["No client", ["Loose"]],
    ]);
    expect(labels(groupTasks(tasks, "project", { today, groupOrder: [2, 1] }))).toEqual([
      ["Kowalski Dental · No project", ["Dental"]],
      ["Stalmet · Shop", ["Shop"]],
      ["Stalmet · No project", ["Stalmet misc"]],
      ["Bakery · No project", ["Bakery"]],
      ["No client", ["Loose"]],
    ]);
  });

  it("by status, what's moving first, then in the order of Settings, or not at all", () => {
    const statuses = [
      { key: "todo", label: "To do", position: 1 },
      { key: "in_progress", label: "In progress", position: 2 },
      { key: "waiting", label: "Waiting", position: 3 },
      { key: "in_review", label: "In review", position: 0 },
    ];
    const tasks = [
      task("Todo"),
      task("Doing", { status: "in_progress", statusCategory: "in_progress" }),
      task("Wait", { status: "waiting", statusCategory: "waiting" }),
      task("Review", { status: "in_review", statusCategory: "in_progress" }),
    ];
    expect(labels(groupTasks(tasks, "status", { today, statuses }))).toEqual([
      ["In review", ["Review"]],
      ["In progress", ["Doing"]],
      ["Waiting", ["Wait"]],
      ["To do", ["Todo"]],
    ]);
    expect(labels(groupTasks(tasks, "none", { today }))).toEqual([
      ["", ["Todo", "Doing", "Wait", "Review"]],
    ]);
    expect(groupTasks([], "none", { today })).toEqual([]);
  });
});
