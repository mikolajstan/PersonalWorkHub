import { and, asc, eq, isNull, ne, sql } from "drizzle-orm";
import {
  GROUP_COLOR_ORDER,
  type Color,
  type Group,
  type GroupCreate,
  type GroupUpdate,
} from "@workhub/shared";
import type { Db, DbOrTx } from "../db";
import { clientGroups } from "../db/schema";
import { nowIso } from "../lib/time";
import { badRequest, conflict, notFound } from "./errors";

type GroupRow = typeof clientGroups.$inferSelect;

// The database stores colours as plain text; the API promises one of the palette's names.
const toGroup = (row: GroupRow): Group => ({ ...row, color: row.color as Color });

export function listGroups(db: DbOrTx, options: { includeDeleted: boolean }): Group[] {
  return db
    .select()
    .from(clientGroups)
    .where(options.includeDeleted ? undefined : isNull(clientGroups.deletedAt))
    .orderBy(asc(clientGroups.position), asc(clientGroups.name))
    .all()
    .map(toGroup);
}

export function getGroup(db: DbOrTx, id: number): Group {
  const row = db.select().from(clientGroups).where(eq(clientGroups.id, id)).get();
  if (!row) notFound("group", id);
  return toGroup(row);
}

/** For references in a request body: the group must exist and not be deleted. */
export function requireActiveGroup(db: DbOrTx, id: number): void {
  const row = db.select().from(clientGroups).where(eq(clientGroups.id, id)).get();
  if (!row) badRequest("group_not_found", `Group ${id} does not exist`);
  if (row.deletedAt)
    badRequest("group_deleted", `Group "${row.name}" is deleted. Restore it first.`);
}

/** Names are unique whatever the letter case: "netivo" and "Netivo" are the same group. */
function findByName(db: DbOrTx, name: string, exceptId?: number): GroupRow | undefined {
  return db
    .select()
    .from(clientGroups)
    .where(
      and(
        sql`lower(${clientGroups.name}) = lower(${name})`,
        exceptId === undefined ? undefined : ne(clientGroups.id, exceptId),
      ),
    )
    .get();
}

/**
 * The colour for a new group: the first of GROUP_COLOR_ORDER that no group uses. Once all are
 * taken it starts again from the top (any colour can still be picked in Settings).
 */
function nextGroupColor(db: DbOrTx): Color {
  const used = new Set(
    db
      .select({ color: clientGroups.color })
      .from(clientGroups)
      .where(isNull(clientGroups.deletedAt))
      .all()
      .map((row) => row.color),
  );
  return GROUP_COLOR_ORDER.find((color) => !used.has(color)) ?? GROUP_COLOR_ORDER[0];
}

/** Creates a group. If a deleted group has the same name, it is restored instead. */
export function createGroup(db: Db, input: GroupCreate): Group {
  return db.transaction((tx) => {
    const existing = findByName(tx, input.name);
    if (existing && !existing.deletedAt) {
      conflict("group_exists", `A group named "${existing.name}" already exists`);
    }
    if (existing) {
      tx.update(clientGroups)
        .set({
          name: input.name,
          color: input.color,
          position: input.position,
          deletedAt: null,
          updatedAt: nowIso(),
        })
        .where(eq(clientGroups.id, existing.id))
        .run();
      return getGroup(tx, existing.id);
    }

    const last = tx
      .select({ position: sql<number>`coalesce(max(${clientGroups.position}), 0)` })
      .from(clientGroups)
      .get();
    const row = tx
      .insert(clientGroups)
      .values({
        name: input.name,
        color: input.color ?? nextGroupColor(tx),
        position: input.position ?? (last?.position ?? 0) + 1,
      })
      .returning()
      .get();
    return toGroup(row);
  });
}

export function updateGroup(db: Db, id: number, input: GroupUpdate): Group {
  return db.transaction((tx) => {
    getGroup(tx, id); // 404 if missing
    if (input.name !== undefined) {
      const clash = findByName(tx, input.name, id);
      if (clash) conflict("group_exists", `A group named "${clash.name}" already exists`);
    }
    // Drizzle skips fields that are undefined, so only what was sent changes.
    tx.update(clientGroups)
      .set({ name: input.name, color: input.color, position: input.position, updatedAt: nowIso() })
      .where(eq(clientGroups.id, id))
      .run();
    return getGroup(tx, id);
  });
}

/** Marks a group as deleted (or restores it). Nothing is removed from the database. */
export function setGroupDeleted(db: DbOrTx, id: number, deleted: boolean): Group {
  const group = getGroup(db, id);
  if (Boolean(group.deletedAt) === deleted) return group;
  db.update(clientGroups)
    .set({ deletedAt: deleted ? nowIso() : null, updatedAt: nowIso() })
    .where(eq(clientGroups.id, id))
    .run();
  return getGroup(db, id);
}
