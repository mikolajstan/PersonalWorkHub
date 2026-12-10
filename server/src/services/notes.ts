import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type {
  TaskNote,
  TaskNoteCreate,
  TaskNoteEntry,
  TaskNoteEntryCreate,
  TaskNoteEntryUpdate,
  TaskNoteList,
  TaskNoteUpdate,
} from "@workhub/shared";
import type { Db, DbOrTx } from "../db";
import { taskNoteEntries, taskNotes } from "../db/schema";
import { nowIso } from "../lib/time";
import { badRequest, notFound } from "./errors";
import { requireTaskRow, touchTask } from "./tasks";

// A task's notes: each has a label and its own dated entries, newest first. Notes and entries
// are marked as deleted rather than removed, so a deleted one can be brought back.

type NoteRow = typeof taskNotes.$inferSelect;

/** The task's notes that aren't deleted, in order, each with its entries that aren't deleted. */
export function loadTaskNotes(db: DbOrTx, taskId: number): TaskNote[] {
  return loadNotesOfTasks(db, [taskId]).get(taskId) ?? [];
}

/**
 * The notes of several tasks at once (two queries in all), by task id. Notes and entries marked
 * as deleted are left out unless includeDeleted is set.
 */
export function loadNotesOfTasks(
  db: DbOrTx,
  taskIds: number[],
  { includeDeleted = false } = {},
): Map<number, TaskNote[]> {
  const byTask = new Map<number, TaskNote[]>(taskIds.map((id) => [id, []]));
  if (taskIds.length === 0) return byTask;
  const notes = db
    .select()
    .from(taskNotes)
    .where(
      and(
        inArray(taskNotes.taskId, taskIds),
        includeDeleted ? undefined : isNull(taskNotes.deletedAt),
      ),
    )
    .orderBy(asc(taskNotes.position), asc(taskNotes.id))
    .all();
  for (const note of withEntries(db, notes, includeDeleted)) byTask.get(note.taskId)!.push(note);
  return byTask;
}

/** GET /tasks/:id/notes: one task's notes, with the deleted ones on request. */
export function listTaskNotes(db: DbOrTx, taskId: number, includeDeleted: boolean): TaskNoteList {
  requireTaskRow(db, taskId);
  const items = loadNotesOfTasks(db, [taskId], { includeDeleted }).get(taskId)!;
  return { items, total: items.length };
}

/** Adds each note's entries, newest first, with one query for all the notes. */
function withEntries(db: DbOrTx, notes: NoteRow[], includeDeleted = false): TaskNote[] {
  if (notes.length === 0) return [];
  const entries = db
    .select()
    .from(taskNoteEntries)
    .where(
      and(
        inArray(
          taskNoteEntries.noteId,
          notes.map((note) => note.id),
        ),
        includeDeleted ? undefined : isNull(taskNoteEntries.deletedAt),
      ),
    )
    .orderBy(desc(taskNoteEntries.createdAt), desc(taskNoteEntries.id))
    .all();
  return notes.map((note) => ({
    ...note,
    entries: entries.filter((entry) => entry.noteId === note.id),
  }));
}

function requireNote(db: DbOrTx, id: number): NoteRow {
  const row = db.select().from(taskNotes).where(eq(taskNotes.id, id)).get();
  if (!row) notFound("note", id);
  return row;
}

/** The task a note belongs to. */
export function noteTaskId(db: DbOrTx, noteId: number): number {
  return requireNote(db, noteId).taskId;
}

/** One note with its entries that aren't deleted. A deleted note is still returned, with deletedAt. */
export function getNote(db: DbOrTx, id: number): TaskNote {
  return withEntries(db, [requireNote(db, id)])[0]!;
}

function requireEntry(db: DbOrTx, id: number): TaskNoteEntry {
  const row = db.select().from(taskNoteEntries).where(eq(taskNoteEntries.id, id)).get();
  if (!row) notFound("note_entry", id);
  return row;
}

/** Adds a note at the end of the task's notes, with its label and first entry. */
export function createNote(db: Db, taskId: number, input: TaskNoteCreate): TaskNote {
  return db.transaction((tx) => {
    requireTaskRow(tx, taskId);
    const now = nowIso();
    const { last } = tx
      .select({ last: sql<number>`coalesce(max(${taskNotes.position}), 0)` })
      .from(taskNotes)
      .where(eq(taskNotes.taskId, taskId))
      .get()!;
    const note = tx
      .insert(taskNotes)
      .values({ taskId, label: input.label, position: last + 1, createdAt: now, updatedAt: now })
      .returning()
      .get();
    tx.insert(taskNoteEntries)
      .values({ noteId: note.id, body: input.body, createdAt: now, updatedAt: now })
      .run();
    touchTask(tx, taskId);
    return getNote(tx, note.id);
  });
}

/** Renames a note, or moves it. */
export function updateNote(db: Db, id: number, input: TaskNoteUpdate): TaskNote {
  return db.transaction((tx) => {
    const note = requireNote(tx, id);
    tx.update(taskNotes)
      .set({ label: input.label, position: input.position, updatedAt: nowIso() })
      .where(eq(taskNotes.id, id))
      .run();
    touchTask(tx, note.taskId);
    return getNote(tx, id);
  });
}

/** Marks a note as deleted, with its entries, or brings it back. */
export function setNoteDeleted(db: Db, id: number, deleted: boolean): TaskNote {
  return db.transaction((tx) => {
    const note = requireNote(tx, id);
    if (Boolean(note.deletedAt) !== deleted) {
      tx.update(taskNotes)
        .set({ deletedAt: deleted ? nowIso() : null, updatedAt: nowIso() })
        .where(eq(taskNotes.id, id))
        .run();
      touchTask(tx, note.taskId);
    }
    return getNote(tx, id);
  });
}

/** Adds an entry to a note, dated now. */
export function addNoteEntry(db: Db, noteId: number, input: TaskNoteEntryCreate): TaskNoteEntry {
  return db.transaction((tx) => {
    const note = requireNote(tx, noteId);
    if (note.deletedAt) {
      badRequest("note_deleted", `The note "${note.label}" is deleted. Restore it first.`);
    }
    const now = nowIso();
    const entry = tx
      .insert(taskNoteEntries)
      .values({ noteId, body: input.body, createdAt: now, updatedAt: now })
      .returning()
      .get();
    tx.update(taskNotes).set({ updatedAt: now }).where(eq(taskNotes.id, noteId)).run();
    touchTask(tx, note.taskId);
    return entry;
  });
}

/** Changes an entry's text. It keeps its date; updatedAt shows that it was edited. */
export function updateNoteEntry(db: Db, id: number, input: TaskNoteEntryUpdate): TaskNoteEntry {
  return db.transaction((tx) => {
    const entry = requireEntry(tx, id);
    if (input.body === entry.body) return entry;
    const row = tx
      .update(taskNoteEntries)
      .set({ body: input.body, updatedAt: nowIso() })
      .where(eq(taskNoteEntries.id, id))
      .returning()
      .get()!;
    touchTask(tx, requireNote(tx, entry.noteId).taskId);
    return row;
  });
}

/** Marks an entry as deleted, or brings it back. */
export function setNoteEntryDeleted(db: Db, id: number, deleted: boolean): TaskNoteEntry {
  return db.transaction((tx) => {
    const entry = requireEntry(tx, id);
    if (Boolean(entry.deletedAt) === deleted) return entry;
    const row = tx
      .update(taskNoteEntries)
      // Deleting isn't editing: keep updatedAt, which marks an entry as edited.
      .set({ deletedAt: deleted ? nowIso() : null, updatedAt: entry.updatedAt })
      .where(eq(taskNoteEntries.id, id))
      .returning()
      .get()!;
    touchTask(tx, requireNote(tx, entry.noteId).taskId);
    return row;
  });
}
