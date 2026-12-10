import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import {
  OPEN_STATUS_CATEGORIES,
  type Client,
  type ClientCreate,
  type ClientUpdate,
} from "@workhub/shared";
import type { Db, DbOrTx } from "../db";
import { clients, projects, tasks } from "../db/schema";
import { blankToNull } from "../lib/text";
import { nowIso } from "../lib/time";
import { badRequest, notFound } from "./errors";
import { requireActiveGroup } from "./groups";
import { loadPassportFields, replacePassportFields } from "./passport";
import { statusIn } from "./task-statuses";

// Counts computed by SQLite for each client row ("correlated subqueries").
// The conditions are built with and(eq(...)) rather than written out in the sql`` text on
// purpose: in a query on one table, Drizzle leaves out table names for columns written directly
// in sql``, so `${projects.clientId} = ${clients.id}` would become "client_id" = "id", and
// SQLite would read "id" as the project's id. Inside and(), columns keep their table names.
const projectCount = sql<number>`(select count(*) from ${projects} where ${and(
  eq(projects.clientId, clients.id),
  isNull(projects.deletedAt),
)})`;
const openTaskCount = sql<number>`(select count(*) from ${tasks} where ${and(
  eq(tasks.clientId, clients.id),
  isNull(tasks.parentId),
  statusIn(OPEN_STATUS_CATEGORIES),
)})`;

function selectClients(db: DbOrTx) {
  return db.select({ client: clients, projectCount, openTaskCount }).from(clients);
}

type ClientRows = ReturnType<ReturnType<typeof selectClients>["all"]>;

/** Adds the passport lines to the rows and shapes them the way the API returns clients. */
function toClients(db: DbOrTx, rows: ClientRows): Client[] {
  const fields = loadPassportFields(
    db,
    "client",
    rows.map((row) => row.client.id),
  );
  return rows.map(({ client, projectCount, openTaskCount }) => ({
    ...client,
    passportFields: fields.get(client.id) ?? [],
    projectCount,
    openTaskCount,
  }));
}

export function listClients(
  db: DbOrTx,
  options: { groupId?: number; includeDeleted: boolean },
): Client[] {
  const rows = selectClients(db)
    .where(
      and(
        options.groupId === undefined ? undefined : eq(clients.groupId, options.groupId),
        options.includeDeleted ? undefined : isNull(clients.deletedAt),
      ),
    )
    .orderBy(asc(sql`${clients.name} collate nocase`))
    .all();
  return toClients(db, rows);
}

export function getClient(db: DbOrTx, id: number): Client {
  const rows = selectClients(db).where(eq(clients.id, id)).all();
  if (rows.length === 0) notFound("client", id);
  return toClients(db, rows)[0]!;
}

/** For references in a request body: the client must exist and not be deleted. */
export function requireActiveClient(db: DbOrTx, id: number): typeof clients.$inferSelect {
  const row = db.select().from(clients).where(eq(clients.id, id)).get();
  if (!row) badRequest("client_not_found", `Client ${id} does not exist`);
  if (row.deletedAt)
    badRequest("client_deleted", `Client "${row.name}" is deleted. Restore it first.`);
  return row;
}

export function createClient(db: Db, input: ClientCreate): Client {
  return db.transaction((tx) => {
    if (input.groupId != null) requireActiveGroup(tx, input.groupId);
    const row = tx
      .insert(clients)
      .values({
        name: input.name,
        groupId: input.groupId ?? null,
        domain: blankToNull(input.domain) ?? null,
        guidelines: blankToNull(input.guidelines) ?? null,
      })
      .returning()
      .get();
    if (input.passportFields) {
      replacePassportFields(tx, { clientId: row.id }, input.passportFields);
    }
    return getClient(tx, row.id);
  });
}

export function updateClient(db: Db, id: number, input: ClientUpdate): Client {
  return db.transaction((tx) => {
    const existing = getClient(tx, id);
    if (existing.builtIn) {
      // Its name comes from the group, and it only makes sense inside that group.
      if (input.name !== undefined && input.name !== existing.name) {
        badRequest(
          "built_in_client",
          `"${existing.name}" is named after its group. Rename the group instead.`,
        );
      }
      if (input.groupId !== undefined && input.groupId !== existing.groupId) {
        badRequest("built_in_client", `"${existing.name}" always stays in its own group.`);
      }
    }
    if (input.groupId != null && input.groupId !== existing.groupId) {
      requireActiveGroup(tx, input.groupId);
    }
    tx.update(clients)
      .set({
        name: input.name,
        groupId: input.groupId,
        domain: blankToNull(input.domain),
        guidelines: blankToNull(input.guidelines),
        updatedAt: nowIso(),
      })
      .where(eq(clients.id, id))
      .run();
    if (input.passportFields) {
      replacePassportFields(tx, { clientId: id }, input.passportFields);
    }
    return getClient(tx, id);
  });
}

/** Marks a client as deleted (or restores it). Its projects and tasks are kept as they are. */
export function setClientDeleted(db: DbOrTx, id: number, deleted: boolean): Client {
  const client = getClient(db, id);
  if (Boolean(client.deletedAt) === deleted) return client;
  db.update(clients)
    .set({ deletedAt: deleted ? nowIso() : null, updatedAt: nowIso() })
    .where(eq(clients.id, id))
    .run();
  return getClient(db, id);
}
