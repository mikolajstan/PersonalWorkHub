import { eq, sql } from "drizzle-orm";
import type { ChecklistItem, ChecklistItemCreate, ChecklistItemUpdate } from "@workhub/shared";
import type { Db, DbOrTx } from "../db";
import { checklistItems } from "../db/schema";
import { nowIso } from "../lib/time";
import { notFound } from "./errors";
import { recordTaskEvent } from "./task-events";
import { requireTaskRow, touchTask } from "./tasks";

function requireItem(db: DbOrTx, id: number): ChecklistItem {
  const row = db.select().from(checklistItems).where(eq(checklistItems.id, id)).get();
  if (!row) notFound("checklist_item", id);
  return row;
}

/** Adds a line at the end of a task's checklist. */
export function addChecklistItem(
  db: Db,
  taskId: number,
  input: ChecklistItemCreate,
): ChecklistItem {
  return db.transaction((tx) => {
    requireTaskRow(tx, taskId);
    const { last } = tx
      .select({ last: sql<number>`coalesce(max(${checklistItems.position}), 0)` })
      .from(checklistItems)
      .where(eq(checklistItems.taskId, taskId))
      .get()!;
    const row = tx
      .insert(checklistItems)
      .values({ taskId, text: input.text, position: last + 1 })
      .returning()
      .get();
    touchTask(tx, taskId);
    recordTaskEvent(tx, {
      taskId,
      type: "checklist_added",
      toValue: input.text,
      createdAt: nowIso(),
    });
    return row;
  });
}

/** Edits a line, ticks it off, or moves it. Ticking it records when. */
export function updateChecklistItem(db: Db, id: number, input: ChecklistItemUpdate): ChecklistItem {
  return db.transaction((tx) => {
    const existing = requireItem(tx, id);
    const now = nowIso();
    const toggled = input.done !== undefined && input.done !== existing.done;
    const row = tx
      .update(checklistItems)
      .set({
        text: input.text,
        position: input.position,
        ...(toggled ? { done: input.done, doneAt: input.done ? now : null } : {}),
        updatedAt: now,
      })
      .where(eq(checklistItems.id, id))
      .returning()
      .get()!;
    touchTask(tx, existing.taskId);
    // Moving a step isn't recorded; editing or ticking it is.
    const record = (values: {
      type: "checklist_edited" | "checklist_checked" | "checklist_unchecked";
      fromValue?: string;
      toValue: string;
    }) => recordTaskEvent(tx, { taskId: existing.taskId, createdAt: now, ...values });
    if (input.text !== undefined && input.text !== existing.text) {
      record({ type: "checklist_edited", fromValue: existing.text, toValue: input.text });
    }
    if (toggled)
      record({ type: input.done ? "checklist_checked" : "checklist_unchecked", toValue: row.text });
    return row;
  });
}

/** Removes a line. Checklist lines are content, like text in the notes, so they really go. */
export function deleteChecklistItem(db: Db, id: number): void {
  db.transaction((tx) => {
    const existing = requireItem(tx, id);
    tx.delete(checklistItems).where(eq(checklistItems.id, id)).run();
    touchTask(tx, existing.taskId);
    recordTaskEvent(tx, {
      taskId: existing.taskId,
      type: "checklist_removed",
      fromValue: existing.text,
      createdAt: nowIso(),
    });
  });
}
