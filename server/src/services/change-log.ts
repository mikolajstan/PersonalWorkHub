import type { Project } from "@workhub/shared";
import { logChange, type LogKind } from "../lib/log";

/*
 * Changes to everything other than tasks, in words, for the server log. (A task's changes are
 * written from its history, services/task-events.ts.) The routes and the agents' tools (src/mcp)
 * call these once a change is saved, so a refused change writes nothing here: the request log says
 * why it was refused.
 *
 *   Client   #3 "Acme": Added
 *   Client   #3 "Acme": Name changed from "Acme Inc" to "Acme"; Guidelines changed
 *   Client   #3 "Acme": Deleted
 */

/** One field worth logging, and how its value reads. */
export interface LoggedField<T> {
  key: keyof T & string;
  label: string;
  /** Long text or a list: the log says it changed, not what to. */
  long?: boolean;
  /** How a value reads, when quoting it as text isn't right (a group's name for its id). */
  format?: (value: unknown) => string;
}

/** The passport, which clients and projects both have. */
export const PASSPORT_FIELDS: LoggedField<{
  domain: string | null;
  workFolder: string | null;
  guidelines: string | null;
  passportFields: unknown[];
}>[] = [
  { key: "domain", label: "Domain" },
  { key: "workFolder", label: "Work folder" },
  { key: "guidelines", label: "Guidelines", long: true },
  { key: "passportFields", label: "Passport fields", long: true },
];

/** `#3 "Acme"`: how the log names a client, project, group, tag or status. */
export function named(id: number, name: string): string {
  return `#${id} ${quote(name)}`;
}

/**
 * Writes `<subject>: <what>` to the log, e.g. `#3 "Acme": Added`, or only what changed when
 * there's one of the kind (the settings).
 */
export function logChangeOf(kind: LogKind, subject: string, what: string): void {
  logChange(kind, subject ? `${subject}: ${what}` : what);
}

/**
 * Writes what changed between before and after, one sentence per field, all on one line. Nothing
 * is written when none of the fields changed (e.g. only the sort order did).
 */
export function logUpdate<T>(
  kind: LogKind,
  subject: string,
  before: T,
  after: T,
  fields: LoggedField<T>[],
): void {
  const changes = describeChanges(before, after, fields);
  if (changes.length > 0) logChangeOf(kind, subject, changes.join("; "));
}

export function describeChanges<T>(before: T, after: T, fields: LoggedField<T>[]): string[] {
  const changes: string[] = [];
  for (const field of fields) {
    const from = before[field.key];
    const to = after[field.key];
    if (JSON.stringify(from) === JSON.stringify(to)) continue;
    if (field.long) {
      const verb = isEmpty(from) ? "added" : isEmpty(to) ? "removed" : "changed";
      changes.push(`${field.label} ${verb}`);
    } else {
      const format = field.format ?? formatValue;
      changes.push(`${field.label} changed from ${format(from)} to ${format(to)}`);
    }
  }
  return changes;
}

function isEmpty(value: unknown): boolean {
  return (
    value === null || value === undefined || value === "" || (Array.isArray(value) && !value.length)
  );
}

/** `"Acme"`, `none`, `yes`, `14`. */
export function formatValue(value: unknown): string {
  if (isEmpty(value)) return "none";
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (typeof value === "string") return quote(value);
  return String(value);
}

/** A name in quotes, cut after 60 characters so a long one doesn't flood the line. */
function quote(text: string): string {
  return `"${text.length > 60 ? `${text.slice(0, 59)}…` : text}"`;
}

// Projects are changed by both the routes and the agents' tools, so what's logged is kept here.

const PROJECT_FIELDS: LoggedField<Project>[] = [{ key: "name", label: "Name" }, ...PASSPORT_FIELDS];

export function logProjectAdded(project: Project): void {
  logChangeOf("project", named(project.id, project.name), "Added");
}

export function logProjectUpdate(before: Project, after: Project): void {
  logUpdate("project", named(after.id, after.name), before, after, PROJECT_FIELDS);
}
