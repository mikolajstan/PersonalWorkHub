import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import {
  OPEN_STATUS_CATEGORIES,
  type Project,
  type ProjectCreate,
  type ProjectUpdate,
} from "@workhub/shared";
import type { Db, DbOrTx } from "../db";
import { clients, projects, tasks } from "../db/schema";
import { blankToNull } from "../lib/text";
import { nowIso } from "../lib/time";
import { requireActiveClient } from "./clients";
import { badRequest, notFound } from "./errors";
import { loadPassportFields, replacePassportFields } from "./passport";
import { statusIn } from "./task-statuses";

// Built with and(eq(...)) so the columns keep their table names (see clients.ts).
const openTaskCount = sql<number>`(select count(*) from ${tasks} where ${and(
  eq(tasks.projectId, projects.id),
  isNull(tasks.parentId),
  statusIn(OPEN_STATUS_CATEGORIES),
)})`;

function selectProjects(db: DbOrTx) {
  return db.select({ project: projects, openTaskCount }).from(projects);
}

type ProjectRows = ReturnType<ReturnType<typeof selectProjects>["all"]>;

function toProjects(db: DbOrTx, rows: ProjectRows): Project[] {
  const fields = loadPassportFields(
    db,
    "project",
    rows.map((row) => row.project.id),
  );
  return rows.map(({ project, openTaskCount }) => ({
    ...project,
    passportFields: fields.get(project.id) ?? [],
    openTaskCount,
  }));
}

export function listProjects(
  db: DbOrTx,
  options: { clientId?: number; includeDeleted: boolean },
): Project[] {
  const activeClientIds = db
    .select({ id: clients.id })
    .from(clients)
    .where(isNull(clients.deletedAt));
  const rows = selectProjects(db)
    .where(
      and(
        options.clientId === undefined ? undefined : eq(projects.clientId, options.clientId),
        // A deleted client hides its projects too.
        options.includeDeleted ? undefined : isNull(projects.deletedAt),
        options.includeDeleted ? undefined : inArray(projects.clientId, activeClientIds),
      ),
    )
    .orderBy(asc(sql`${projects.name} collate nocase`))
    .all();
  return toProjects(db, rows);
}

export function getProject(db: DbOrTx, id: number): Project {
  const rows = selectProjects(db).where(eq(projects.id, id)).all();
  if (rows.length === 0) notFound("project", id);
  return toProjects(db, rows)[0]!;
}

/** For references in a request body: the project must exist and not be deleted. */
export function requireActiveProject(db: DbOrTx, id: number): typeof projects.$inferSelect {
  const row = db.select().from(projects).where(eq(projects.id, id)).get();
  if (!row) badRequest("project_not_found", `Project ${id} does not exist`);
  if (row.deletedAt) {
    badRequest("project_deleted", `Project "${row.name}" is deleted. Restore it first.`);
  }
  return row;
}

export function createProject(db: Db, input: ProjectCreate): Project {
  return db.transaction((tx) => {
    requireActiveClient(tx, input.clientId);
    const row = tx
      .insert(projects)
      .values({
        clientId: input.clientId,
        name: input.name,
        domain: blankToNull(input.domain) ?? null,
        workFolder: blankToNull(input.workFolder) ?? null,
        guidelines: blankToNull(input.guidelines) ?? null,
      })
      .returning()
      .get();
    if (input.passportFields) {
      replacePassportFields(tx, { projectId: row.id }, input.passportFields);
    }
    return getProject(tx, row.id);
  });
}

export function updateProject(db: Db, id: number, input: ProjectUpdate): Project {
  return db.transaction((tx) => {
    getProject(tx, id); // 404 if missing
    tx.update(projects)
      .set({
        name: input.name,
        domain: blankToNull(input.domain),
        workFolder: blankToNull(input.workFolder),
        guidelines: blankToNull(input.guidelines),
        updatedAt: nowIso(),
      })
      .where(eq(projects.id, id))
      .run();
    if (input.passportFields) {
      replacePassportFields(tx, { projectId: id }, input.passportFields);
    }
    return getProject(tx, id);
  });
}

/** Marks a project as deleted (or restores it). Its tasks are kept as they are. */
export function setProjectDeleted(db: DbOrTx, id: number, deleted: boolean): Project {
  const project = getProject(db, id);
  if (Boolean(project.deletedAt) === deleted) return project;
  db.update(projects)
    .set({ deletedAt: deleted ? nowIso() : null, updatedAt: nowIso() })
    .where(eq(projects.id, id))
    .run();
  return getProject(db, id);
}
