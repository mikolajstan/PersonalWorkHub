import type { z } from "zod";
import { IdParamsSchema } from "@workhub/shared";
import type { Db } from "../db";
import { defineRoute, type ApiContext } from "../http/route";
import type { LogKind } from "../lib/log";
import { logChangeOf } from "../services/change-log";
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
    /** Reads it as it is (404 when it doesn't exist), to tell whether a request changed it. */
    get: (id: number) => { deletedAt: string | null };
    setDeleted: (id: number, deleted: boolean) => T;
    /** How the notification names it, e.g. `Group "Netivo"`, and the task it belongs to. */
    describe: (item: T) => { name: string; taskId?: number | null };
    whatHappens: string;
    /**
     * Writes "Deleted" and "Restored" to the server log, under this kind and name, e.g.
     * `#3 "Acme"`. Left out for notes and their entries, which the task's history logs.
     */
    log?: { kind: LogKind; subject: (item: T) => string };
    /**
     * Adds DELETE /things/:id/permanently, which removes one that is already deleted, for good
     * (#76). Only for task notes and their entries so far.
     */
    purge?: (id: number) => void;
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
      // Deleting something already deleted changes nothing, and adds no notification.
      const changed = !options.get(params.id).deletedAt;
      const item = options.setDeleted(params.id, true);
      if (changed) {
        const { name, taskId } = options.describe(item);
        recordDeleted(options.db, {
          title: `${name} was deleted`,
          undoPath: `/api${options.path}/${params.id}/restore`,
          taskId,
        });
        if (options.log) logChangeOf(options.log.kind, options.log.subject(item), "Deleted");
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
      // Restoring something that wasn't deleted changes nothing, and logs nothing. (Comparing
      // times instead fails when the last change was in the same millisecond.)
      const changed = Boolean(options.get(params.id).deletedAt);
      const item = options.setDeleted(params.id, false);
      markUndone(options.db, `/api${options.path}/${params.id}/restore`);
      if (options.log && changed) {
        logChangeOf(options.log.kind, options.log.subject(item), "Restored");
      }
      return item;
    },
  );

  const { purge } = options;
  if (purge) {
    defineRoute(
      api,
      {
        method: "delete",
        path: `${options.path}/:id/permanently`,
        tag: options.tag,
        summary: `Delete a deleted ${options.noun} permanently`,
        description: `Removes it from the database for good: it can't be restored any more. Only a ${options.noun} that is already deleted (DELETE ${options.path}/{id}) can be. Its notifications in the bell stop offering Undo.`,
        params: IdParamsSchema,
        errors: {
          400: `The ${options.noun} isn't deleted.`,
          404: `The ${options.noun} does not exist.`,
        },
      },
      ({ params }) => purge(params.id),
    );
  }
}
