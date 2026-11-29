import type { z } from "zod";
import { IdParamsSchema } from "@workhub/shared";
import { defineRoute, type ApiContext } from "../http/route";

/**
 * The two routes every soft-deletable resource has:
 *   DELETE /things/:id          marks it as deleted (nothing is removed)
 *   POST   /things/:id/restore  brings it back
 */
export function softDeleteRoutes(
  api: ApiContext,
  options: {
    path: string;
    tag: string;
    noun: string;
    /** Schema of the resource. The response is checked against it at runtime. */
    schema: z.ZodType;
    setDeleted: (id: number, deleted: boolean) => unknown;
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
      description: `Nothing is removed from the database: the ${options.noun} gets a deletedAt time and disappears from lists. ${options.whatHappens} Restore it with POST ${options.path}/{id}/restore.`,
      params: IdParamsSchema,
      response: options.schema,
      errors: { 404: `The ${options.noun} does not exist.` },
    },
    ({ params }) => options.setDeleted(params.id, true),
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
    ({ params }) => options.setDeleted(params.id, false),
  );
}
