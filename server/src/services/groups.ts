import { and, asc, eq, isNull, ne, sql } from "drizzle-orm";
import {
  builtInClientName,
  nextGroupColor,
  type Color,
  type Group,
  type GroupCreate,
  type GroupUpdate,
} from "@workhub/shared";
import type { Db, DbOrTx } from "../db";
import { clientGroups, clients } from "../db/schema";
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
export function findGroupByName(db: DbOrTx, name: string, exceptId?: number): GroupRow | undefined {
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

/** The colour for a new group: the first of GROUP_COLOR_ORDER that no group uses. */
function colorForNewGroup(db: DbOrTx): Color {
  const used = db
    .select({ color: clientGroups.color })
    .from(clientGroups)
    .where(isNull(clientGroups.deletedAt))
    .all()
    .map((row) => row.color);
  return nextGroupColor(used);
}

/**
 * Makes sure the group has its built-in client, the client for work for the group itself, and
 * that it's named after the group: "Netivo (internal)". Called whenever a group is created,
 * renamed or brought back. A new built-in client of a deleted group is deleted with it.
 */
function syncBuiltInClient(db: DbOrTx, group: GroupRow): void {
  const name = builtInClientName(group.name);
  const existing = db
    .select()
    .from(clients)
    .where(and(eq(clients.groupId, group.id), eq(clients.builtIn, true)))
    .get();
  if (!existing) {
    db.insert(clients)
      .values({ name, groupId: group.id, builtIn: true, deletedAt: group.deletedAt })
      .run();
  } else if (existing.name !== name) {
    db.update(clients).set({ name, updatedAt: nowIso() }).where(eq(clients.id, existing.id)).run();
  }
}

/**
 * Restores the group's built-in client if it was deleted together with the group (both got the
 * same deletedAt). One you deleted on its own before stays deleted.
 */
function restoreBuiltInClient(db: DbOrTx, groupId: number, groupDeletedAt: string): void {
  db.update(clients)
    .set({ deletedAt: null, updatedAt: nowIso() })
    .where(
      and(
        eq(clients.groupId, groupId),
        eq(clients.builtIn, true),
        eq(clients.deletedAt, groupDeletedAt),
      ),
    )
    .run();
}

/** Creates a group. If a deleted group has the same name, it is restored instead. */
export function createGroup(db: Db, input: GroupCreate): Group {
  return db.transaction((tx) => {
    const existing = findGroupByName(tx, input.name);
    if (existing && !existing.deletedAt) {
      conflict("group_exists", `A group named "${existing.name}" already exists`);
    }
    if (existing) {
      const row = tx
        .update(clientGroups)
        .set({
          name: input.name,
          color: input.color,
          position: input.position,
          deletedAt: null,
          updatedAt: nowIso(),
        })
        .where(eq(clientGroups.id, existing.id))
        .returning()
        .get();
      if (existing.deletedAt) restoreBuiltInClient(tx, existing.id, existing.deletedAt);
      syncBuiltInClient(tx, row);
      return toGroup(row);
    }

    const last = tx
      .select({ position: sql<number>`coalesce(max(${clientGroups.position}), 0)` })
      .from(clientGroups)
      .get();
    const row = tx
      .insert(clientGroups)
      .values({
        name: input.name,
        color: input.color ?? colorForNewGroup(tx),
        position: input.position ?? (last?.position ?? 0) + 1,
      })
      .returning()
      .get();
    syncBuiltInClient(tx, row);
    return toGroup(row);
  });
}

export function updateGroup(db: Db, id: number, input: GroupUpdate): Group {
  return db.transaction((tx) => {
    getGroup(tx, id); // 404 if missing
    if (input.name !== undefined) {
      const clash = findGroupByName(tx, input.name, id);
      if (clash) conflict("group_exists", `A group named "${clash.name}" already exists`);
    }
    // Drizzle skips fields that are undefined, so only what was sent changes.
    const row = tx
      .update(clientGroups)
      .set({ name: input.name, color: input.color, position: input.position, updatedAt: nowIso() })
      .where(eq(clientGroups.id, id))
      .returning()
      .get();
    if (input.name !== undefined) syncBuiltInClient(tx, row);
    return toGroup(row);
  });
}

/**
 * Marks a group as deleted (or restores it). Nothing is removed from the database. Its built-in
 * client goes and comes back with it; its other clients stay, and show as ungrouped meanwhile.
 */
export function setGroupDeleted(db: Db, id: number, deleted: boolean): Group {
  return db.transaction((tx) => {
    const group = getGroup(tx, id);
    if (Boolean(group.deletedAt) === deleted) return group;
    const now = nowIso();
    if (deleted) {
      // The same moment on both, so a restore can tell the client went with the group.
      tx.update(clients)
        .set({ deletedAt: now, updatedAt: now })
        .where(and(eq(clients.groupId, id), eq(clients.builtIn, true), isNull(clients.deletedAt)))
        .run();
    } else {
      restoreBuiltInClient(tx, id, group.deletedAt!);
    }
    const row = tx
      .update(clientGroups)
      .set({ deletedAt: deleted ? now : null, updatedAt: now })
      .where(eq(clientGroups.id, id))
      .returning()
      .get();
    return toGroup(row);
  });
}
