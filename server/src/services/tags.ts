import { and, asc, eq, isNull, ne, sql } from "drizzle-orm";
import type { Color, Tag, TagCreate, TagUpdate } from "@workhub/shared";
import type { Db, DbOrTx } from "../db";
import { tags, taskTags } from "../db/schema";
import { nowIso } from "../lib/time";
import { conflict, notFound } from "./errors";

type TagRow = typeof tags.$inferSelect;

// Built with eq() so the columns keep their table names (see clients.ts).
const taskCount = sql<number>`(select count(*) from ${taskTags} where ${eq(taskTags.tagId, tags.id)})`;

function selectTags(db: DbOrTx) {
  return db.select({ tag: tags, taskCount }).from(tags);
}

const toTag = ({ tag, taskCount }: { tag: TagRow; taskCount: number }): Tag => ({
  ...tag,
  color: tag.color as Color,
  taskCount,
});

export function listTags(db: DbOrTx, options: { includeDeleted: boolean }): Tag[] {
  return selectTags(db)
    .where(options.includeDeleted ? undefined : isNull(tags.deletedAt))
    .orderBy(asc(tags.position), asc(sql`${tags.name} collate nocase`))
    .all()
    .map(toTag);
}

export function getTag(db: DbOrTx, id: number): Tag {
  const row = selectTags(db).where(eq(tags.id, id)).get();
  if (!row) notFound("tag", id);
  return toTag(row);
}

/** Tag names are unique whatever the letter case: "seo" and "SEO" are the same tag. */
export function findTagByName(db: DbOrTx, name: string, exceptId?: number): TagRow | undefined {
  return db
    .select()
    .from(tags)
    .where(
      and(
        sql`lower(${tags.name}) = lower(${name})`,
        exceptId === undefined ? undefined : ne(tags.id, exceptId),
      ),
    )
    .get();
}

/** Where a new tag goes: after the others. */
function nextPosition(db: DbOrTx): number {
  const last = db
    .select({ max: sql<number | null>`max(${tags.position})` })
    .from(tags)
    .get()?.max;
  return (last ?? 0) + 1;
}

/** Creates a tag. If a deleted tag has the same name, it is restored instead. */
export function createTag(db: Db, input: TagCreate): Tag {
  return db.transaction((tx) => {
    const existing = findTagByName(tx, input.name);
    if (existing && !existing.deletedAt) {
      conflict("tag_exists", `A tag named "${existing.name}" already exists`);
    }
    if (existing) {
      tx.update(tags)
        .set({ name: input.name, color: input.color, deletedAt: null, updatedAt: nowIso() })
        .where(eq(tags.id, existing.id))
        .run();
      return getTag(tx, existing.id);
    }
    const row = tx
      .insert(tags)
      .values({ name: input.name, color: input.color ?? "gray", position: nextPosition(tx) })
      .returning()
      .get();
    return getTag(tx, row.id);
  });
}

export function updateTag(db: Db, id: number, input: TagUpdate): Tag {
  return db.transaction((tx) => {
    getTag(tx, id); // 404 if missing
    if (input.name !== undefined) {
      const clash = findTagByName(tx, input.name, id);
      if (clash) conflict("tag_exists", `A tag named "${clash.name}" already exists`);
    }
    tx.update(tags)
      .set({ name: input.name, color: input.color, position: input.position, updatedAt: nowIso() })
      .where(eq(tags.id, id))
      .run();
    return getTag(tx, id);
  });
}

/** Marks a tag as deleted (or restores it). It disappears from tasks until restored. */
export function setTagDeleted(db: DbOrTx, id: number, deleted: boolean): Tag {
  const tag = getTag(db, id);
  if (Boolean(tag.deletedAt) === deleted) return tag;
  db.update(tags)
    .set({ deletedAt: deleted ? nowIso() : null, updatedAt: nowIso() })
    .where(eq(tags.id, id))
    .run();
  return getTag(db, id);
}

/**
 * Finds the tags with these names, creating missing ones and restoring deleted ones.
 * Used when a task is saved with a list of tag names.
 */
export function resolveTagIds(db: DbOrTx, names: string[]): number[] {
  const ids = new Set<number>();
  for (const name of names) {
    const existing = findTagByName(db, name);
    if (existing) {
      if (existing.deletedAt) {
        db.update(tags)
          .set({ deletedAt: null, updatedAt: nowIso() })
          .where(eq(tags.id, existing.id))
          .run();
      }
      ids.add(existing.id);
    } else {
      ids.add(
        db
          .insert(tags)
          .values({ name, position: nextPosition(db) })
          .returning({ id: tags.id })
          .get().id,
      );
    }
  }
  return [...ids];
}
