import { asc, eq, inArray } from "drizzle-orm";
import type { PassportField } from "@workhub/shared";
import type { DbOrTx } from "../db";
import { passportFields } from "../db/schema";

type Owner = { clientId: number } | { projectId: number };

/** The custom passport lines of many clients (or projects) at once, keyed by their id. */
export function loadPassportFields(
  db: DbOrTx,
  ownerType: "client" | "project",
  ids: number[],
): Map<number, PassportField[]> {
  const byOwner = new Map<number, PassportField[]>();
  if (ids.length === 0) return byOwner;

  const column = ownerType === "client" ? passportFields.clientId : passportFields.projectId;
  const rows = db
    .select()
    .from(passportFields)
    .where(inArray(column, ids))
    .orderBy(asc(passportFields.position), asc(passportFields.id))
    .all();

  for (const row of rows) {
    const ownerId = (ownerType === "client" ? row.clientId : row.projectId)!;
    const list = byOwner.get(ownerId) ?? [];
    list.push({ label: row.label, value: row.value });
    byOwner.set(ownerId, list);
  }
  return byOwner;
}

/**
 * Saves a passport's custom lines. The list is replaced as a whole, like saving a form:
 * these lines are content, the way a paragraph of notes is, so old lines are not kept.
 */
export function replacePassportFields(db: DbOrTx, owner: Owner, fields: PassportField[]): void {
  const where =
    "clientId" in owner
      ? eq(passportFields.clientId, owner.clientId)
      : eq(passportFields.projectId, owner.projectId);
  db.delete(passportFields).where(where).run();

  if (fields.length === 0) return;
  db.insert(passportFields)
    .values(fields.map((field, index) => ({ ...owner, ...field, position: index + 1 })))
    .run();
}
