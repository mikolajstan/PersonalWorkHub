import { and, asc, count, eq, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import {
  BUILT_IN_STATUSES,
  type Color,
  type StatusCategory,
  type TaskStatusCreate,
  type TaskStatusDefinition,
  type TaskStatusUpdate,
} from "@workhub/shared";
import type { Db, DbOrTx } from "../db";
import { taskEvents, tasks, taskStatuses } from "../db/schema";
import { nowIso } from "../lib/time";
import { badRequest, conflict, notFound } from "./errors";

export type StatusRow = typeof taskStatuses.$inferSelect;

// ---------------------------------------------------------------------------
// SQL helpers: what other queries use to ask about a task's status
// ---------------------------------------------------------------------------

// The categories are fixed words from the code, never input, so they can go into SQL as text.
const quoted = (categories: readonly StatusCategory[]) =>
  categories.map((category) => `'${category}'`).join(", ");

/**
 * SQL text: `column` holds a status in one of `categories`. Plain text, for queries written by
 * hand, where Drizzle wouldn't name the right table (see effectiveRank in tasks.ts).
 */
export function statusInSql(categories: readonly StatusCategory[], column: string): string {
  return `${column} in (select "key" from "task_statuses" where "category" in (${quoted(categories)}))`;
}

/** The task's status (tasks.status) is in one of these categories. */
export function statusIn(categories: readonly StatusCategory[], column = `"tasks"."status"`): SQL {
  return sql.raw(statusInSql(categories, column));
}

/** The task's status counts for stuck. */
export function statusCountsForStuck(column = `"tasks"."status"`): SQL {
  return sql.raw(`${column} in (select "key" from "task_statuses" where "counts_for_stuck" = 1)`);
}

// ---------------------------------------------------------------------------
// Looking statuses up
// ---------------------------------------------------------------------------

export function findStatus(db: DbOrTx, key: string): StatusRow | undefined {
  return db.select().from(taskStatuses).where(eq(taskStatuses.key, key)).get();
}

/** For a status sent in a request: it must exist and not be retired. */
export function requireActiveStatus(db: DbOrTx, key: string): StatusRow {
  const row = findStatus(db, key);
  if (!row) {
    badRequest("unknown_status", `There's no status "${key}". GET /api/task-statuses lists them.`);
  }
  if (row.deletedAt) {
    badRequest("status_retired", `The status "${row.label}" is retired. Restore it first.`);
  }
  return row;
}

/** The status the app uses for a category, e.g. for new tasks (todo). */
export function defaultStatus(db: DbOrTx, category: StatusCategory): StatusRow {
  const row = db
    .select()
    .from(taskStatuses)
    .where(and(eq(taskStatuses.category, category), eq(taskStatuses.isDefault, true)))
    .get();
  // Retiring or moving a default always hands the role on, so this only happens if the
  // database was edited by hand.
  if (!row) throw new Error(`No default status for the category ${category}`);
  return row;
}

// ---------------------------------------------------------------------------
// The API: list, create, change, retire, restore
// ---------------------------------------------------------------------------

function toDefinition(row: StatusRow, taskCount: number): TaskStatusDefinition {
  return { ...row, color: row.color as Color, taskCount };
}

function taskCountOf(db: DbOrTx, key: string): number {
  return db.select({ n: count() }).from(tasks).where(eq(tasks.status, key)).get()!.n;
}

export function listTaskStatuses(
  db: DbOrTx,
  options: { includeDeleted: boolean },
): TaskStatusDefinition[] {
  const counts = new Map(
    db
      .select({ status: tasks.status, n: count() })
      .from(tasks)
      .groupBy(tasks.status)
      .all()
      .map((row) => [row.status, row.n]),
  );
  return db
    .select()
    .from(taskStatuses)
    .where(options.includeDeleted ? undefined : isNull(taskStatuses.deletedAt))
    .orderBy(asc(taskStatuses.position), asc(taskStatuses.id))
    .all()
    .map((row) => toDefinition(row, counts.get(row.key) ?? 0));
}

export function getTaskStatus(db: DbOrTx, id: number): TaskStatusDefinition {
  const row = requireRow(db, id);
  return toDefinition(row, taskCountOf(db, row.key));
}

function requireRow(db: DbOrTx, id: number): StatusRow {
  const row = db.select().from(taskStatuses).where(eq(taskStatuses.id, id)).get();
  if (!row) notFound("task status", id);
  return row;
}

/** Two statuses in use with the same label would look the same in every menu. */
function checkLabelFree(db: DbOrTx, label: string, exceptId?: number): void {
  const taken = db
    .select()
    .from(taskStatuses)
    .where(
      and(
        sql`lower(${taskStatuses.label}) = lower(${label})`,
        isNull(taskStatuses.deletedAt),
        exceptId === undefined ? undefined : ne(taskStatuses.id, exceptId),
      ),
    )
    .get();
  if (taken) conflict("status_exists", `There's already a status called "${taken.label}".`);
}

/** "In review" → "in_review"; a number on the end if the key is taken ("in_review_2"). */
function keyFromLabel(db: DbOrTx, label: string): string {
  const base =
    label
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^[^a-z]+|_+$/g, "")
      .slice(0, 36) || "status";
  let key = base;
  for (let n = 2; findStatus(db, key); n++) key = `${base}_${n}`;
  return key;
}

/** Whether a status of this category counts for stuck unless told otherwise. */
const stuckByDefault = (category: StatusCategory) =>
  category === "in_progress" || category === "waiting";

const builtInColor = (category: StatusCategory): Color =>
  BUILT_IN_STATUSES.find((status) => status.category === category)!.color as Color;

export function createTaskStatus(db: Db, input: TaskStatusCreate): TaskStatusDefinition {
  return db.transaction((tx) => {
    checkLabelFree(tx, input.label);
    if (input.key && findStatus(tx, input.key)) {
      conflict("status_key_exists", `The key "${input.key}" is taken (maybe by a retired status).`);
    }
    const last = tx
      .select({ max: sql<number | null>`max(${taskStatuses.position})` })
      .from(taskStatuses)
      .get()!.max;
    const row = tx
      .insert(taskStatuses)
      .values({
        key: input.key ?? keyFromLabel(tx, input.label),
        label: input.label,
        color: input.color ?? builtInColor(input.category),
        category: input.category,
        position: input.position ?? (last ?? 0) + 1,
        countsForStuck: input.countsForStuck ?? stuckByDefault(input.category),
      })
      .returning()
      .get();
    return toDefinition(row, 0);
  });
}

/** Whether any task has, or ever had, this status. */
function everUsed(db: DbOrTx, key: string): boolean {
  if (taskCountOf(db, key) > 0) return true;
  const event = db
    .select({ id: taskEvents.id })
    .from(taskEvents)
    .where(or(eq(taskEvents.fromStatus, key), eq(taskEvents.toStatus, key)))
    .get();
  return event !== undefined;
}

export function updateTaskStatus(
  db: Db,
  id: number,
  input: TaskStatusUpdate,
): TaskStatusDefinition {
  db.transaction((tx) => {
    const row = requireRow(tx, id);
    const now = nowIso();
    if (input.label !== undefined) checkLabelFree(tx, input.label, id);

    if (input.category !== undefined && input.category !== row.category) {
      // A task's category decides whether it's open, stuck, done... so tasks that had this
      // status would change meaning, and their history with it.
      if (everUsed(tx, row.key)) {
        conflict(
          "status_used",
          `Tasks have had the status "${row.label}", so its category can't change. Add a new status instead.`,
        );
      }
      if (row.isDefault) {
        conflict(
          "status_is_default",
          `"${row.label}" is its category's default. Make another status the default first.`,
        );
      }
    }
    if (input.isDefault) {
      if (row.deletedAt) badRequest("status_retired", `"${row.label}" is retired.`);
      const category = input.category ?? row.category;
      tx.update(taskStatuses)
        .set({ isDefault: false, updatedAt: now })
        .where(and(eq(taskStatuses.category, category), ne(taskStatuses.id, id)))
        .run();
    }

    tx.update(taskStatuses)
      .set({
        label: input.label,
        color: input.color,
        category: input.category,
        position: input.position,
        // A status moved to another category takes that category's usual stuck mark, unless the
        // request says otherwise: Done or To do don't count for stuck, In progress and Waiting do.
        countsForStuck:
          input.countsForStuck ??
          (input.category !== undefined && input.category !== row.category
            ? stuckByDefault(input.category)
            : undefined),
        isDefault: input.isDefault,
        updatedAt: now,
      })
      .where(eq(taskStatuses.id, id))
      .run();
  });
  return getTaskStatus(db, id);
}

/**
 * Retires a status: it stays in the database (history keeps naming it) but can't be picked any
 * more. Tasks that have it move to `moveTasksTo`, each with a status change in its history,
 * through `moveTask` (from the tasks service, so the rules for dates stay in one place).
 */
export function retireTaskStatus(
  db: Db,
  id: number,
  moveTasksTo: string | undefined,
  moveTask: (tx: DbOrTx, taskId: number, to: StatusRow, now: string) => void,
): TaskStatusDefinition {
  db.transaction((tx) => {
    const row = requireRow(tx, id);
    if (row.deletedAt) return;
    const now = nowIso();

    const others = tx
      .select()
      .from(taskStatuses)
      .where(
        and(
          eq(taskStatuses.category, row.category),
          isNull(taskStatuses.deletedAt),
          ne(taskStatuses.id, id),
        ),
      )
      .orderBy(asc(taskStatuses.position), asc(taskStatuses.id))
      .all();
    if (others.length === 0) {
      conflict(
        "last_status_of_category",
        `"${row.label}" is the only status left in its category. Every category keeps at least one.`,
      );
    }

    const using = tx.select({ id: tasks.id }).from(tasks).where(eq(tasks.status, row.key)).all();
    if (using.length > 0) {
      if (!moveTasksTo) {
        conflict(
          "status_in_use",
          `${using.length} task(s) have the status "${row.label}". Say which status they move to (moveTasksTo).`,
        );
      }
      if (moveTasksTo === row.key)
        badRequest("invalid_move", "Tasks can't move to the same status.");
      const target = requireActiveStatus(tx, moveTasksTo);
      for (const task of using) moveTask(tx, task.id, target, now);
    }

    // The default role goes to the next status of the category, in menu order.
    if (row.isDefault) {
      tx.update(taskStatuses)
        .set({ isDefault: true, updatedAt: now })
        .where(eq(taskStatuses.id, others[0]!.id))
        .run();
    }
    tx.update(taskStatuses)
      .set({ deletedAt: now, isDefault: false, updatedAt: now })
      .where(eq(taskStatuses.id, id))
      .run();
  });
  return getTaskStatus(db, id);
}

/** Brings a retired status back, so it can be picked again. It doesn't become a default. */
export function restoreTaskStatus(db: Db, id: number): TaskStatusDefinition {
  db.transaction((tx) => {
    const row = requireRow(tx, id);
    if (!row.deletedAt) return;
    checkLabelFree(tx, row.label, id);
    tx.update(taskStatuses)
      .set({ deletedAt: null, updatedAt: nowIso() })
      .where(eq(taskStatuses.id, id))
      .run();
  });
  return getTaskStatus(db, id);
}
