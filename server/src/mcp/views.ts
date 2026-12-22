import type { Client, Project, Task } from "@workhub/shared";

// How the tools' answers look. They fill the agent's context, so they're short: only what helps
// with the work, and nothing that's empty.

/** Kept even when empty or false: leaving them out would say something else. */
const ALWAYS_KEPT = new Set(["tasks", "clients", "created"]);

/**
 * JSON on one line, without null, empty lists, empty texts and false, which all read the same
 * as the field left out.
 */
export function compactJson(value: unknown): string {
  return JSON.stringify(value, (key, field: unknown) => {
    if (ALWAYS_KEPT.has(key)) return field;
    const empty =
      field === null ||
      field === false ||
      field === "" ||
      (Array.isArray(field) && field.length === 0);
    // The top-level value has the key "": it's never dropped.
    return empty && key !== "" ? undefined : field;
  });
}

/** A task as lists show it. */
export function taskSummary(task: Task) {
  const { checklistProgress: steps, subtaskProgress: parts } = task;
  // A cancelled subtask isn't left to do, so it doesn't count (as in the app).
  const partsToDo = parts.total - parts.cancelled;
  return {
    id: task.id,
    title: task.title,
    status: task.status,
    priority: task.priority,
    dueDate: task.dueDate,
    client: task.clientId === null ? null : { id: task.clientId, name: task.clientName },
    project: task.projectId === null ? null : { id: task.projectId, name: task.projectName },
    parent: task.parentId === null ? null : { id: task.parentId, title: task.parentTitle },
    tags: task.tags.map((tag) => tag.name),
    agentAllowed: task.agentAllowed,
    onMyDay: task.myDaySince !== null,
    isStuck: task.isStuck,
    timerRunning: task.timerStartedAt !== null,
    subtasks: partsToDo > 0 ? `${parts.done}/${partsToDo}` : null,
    checklist: steps.total > 0 ? `${steps.done}/${steps.total}` : null,
    remindAt: task.remindAt,
    externalUrl: task.externalUrl,
  };
}

/** A client's or project's passport. Labels can repeat, so it stays a list. */
export function passportOf(record: Client | Project) {
  return {
    domain: record.domain,
    workFolder: record.workFolder,
    guidelines: record.guidelines,
    passport: record.passportFields.map(({ label, value }) => ({ label, value })),
  };
}
