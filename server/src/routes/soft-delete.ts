import type { z } from "zod";
import { IdParamsSchema } from "@workhub/shared";
import type { Db } from "../db";
import { defineRoute, type ApiContext } from "../http/route";
import { nowIso } from "../lib/time";
import { markUndone, recordDeleted } from "../services/notifications";

/**
 * The two routes every soft-deletable resource has:
 *   DELETE /things/:id          marks it as deleted (nothing is removed)
 *   POST   /things/:id/restore  brings it back
 * Deleting also adds a notification to the bell's list, with the restore path, so it can be
 * brought back from there later. Restoring through that path marks the notification as undone.
 */
export function softDeleteRoutes<T extends { deletedAt: string | null }>(
  api: ApiContext,
  options: {
    db: Db;
    path: string;
    tag: string;
    noun: string;
    /** Schema of the resource. The response is checked against it at runtime. */
    schema: z.ZodType;
    setDeleted: (id: number, deleted: boolean) => T;
    /** How the notification names it, e.g. `Group "Netivo"`, and the task it belongs to. */
    describe: (item: T) => { name: string; taskId?: number | null };
    whatHappens: string;
  },
): void {
  defineRoute(
    api,
    {
      method: "delete",
      path: `${options.path}/:id`,
      tag: options.tag,
      summary: `Mark a ${options.noun} as deleted`,
      description: `Nothing is removed from the database: the ${options.noun} gets a deletedAt time and disappears from lists. ${options.whatHappens} Restore it with POST ${options.path}/{id}/restore. A notification with that path is added to the bell's list.`,
      params: IdParamsSchema,
      response: options.schema,
      errors: { 404: `The ${options.noun} does not exist.` },
    },
    ({ params }) => {
      const before = nowIso();
      const item = options.setDeleted(params.id, true);
      // Deleting something already deleted changes nothing, and adds no notification: its
      // deletedAt is from before this request.
      if (item.deletedAt && item.deletedAt >= before) {
        const { name, taskId } = options.describe(item);
        recordDeleted(options.db, {
          title: `${name} was deleted`,
          undoPath: `/api${options.path}/${params.id}/restore`,
          taskId,
        });
      }
      return item;
    },
  );

  defineRoute(
    api,
    {
      method: "post",
      path: `${options.path}/:id/restore`,
      tag: options.tag,
      summary: `Restore a deleted ${options.noun}`,
      params: IdParamsSchema,
      response: options.schema,
      errors: { 404: `The ${options.noun} does not exist.` },
    },
    ({ params }) => {
      const item = options.setDeleted(params.id, false);
      markUndone(options.db, `/api${options.path}/${params.id}/restore`);
      return item;
    },
  );
}
