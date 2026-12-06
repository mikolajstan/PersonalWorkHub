import { z } from "zod";
import {
  ClientCreateSchema,
  ClientListSchema,
  ClientSchema,
  ClientUpdateSchema,
  IdParamsSchema,
  IdQuerySchema,
  IncludeDeletedSchema,
} from "@workhub/shared";
import type { Db } from "../db";
import { defineRoute, type ApiContext } from "../http/route";
import {
  createClient,
  getClient,
  listClients,
  setClientDeleted,
  updateClient,
} from "../services/clients";
import { softDeleteRoutes } from "./soft-delete";

export function clientRoutes(api: ApiContext, { db }: { db: Db }): void {
  const tag = "Clients";

  defineRoute(
    api,
    {
      method: "get",
      path: "/clients",
      tag,
      summary: "List clients",
      description: "Sorted by name, each with its passport and counts.",
      query: z.object({
        groupId: IdQuerySchema.optional().meta({ description: "Only clients in this group." }),
        includeDeleted: IncludeDeletedSchema,
      }),
      response: ClientListSchema,
    },
    ({ query }) => {
      const items = listClients(db, {
        groupId: query.groupId,
        includeDeleted: query.includeDeleted === "true",
      });
      return { items, total: items.length };
    },
  );

  defineRoute(
    api,
    {
      method: "post",
      path: "/clients",
      tag,
      summary: "Create a client",
      body: ClientCreateSchema,
      response: ClientSchema,
      status: 201,
    },
    ({ body }) => createClient(db, body),
  );

  defineRoute(
    api,
    {
      method: "get",
      path: "/clients/:id",
      tag,
      summary: "Get one client",
      description: "Works for deleted clients too: check deletedAt.",
      params: IdParamsSchema,
      response: ClientSchema,
      errors: { 404: "The client does not exist." },
    },
    ({ params }) => getClient(db, params.id),
  );

  defineRoute(
    api,
    {
      method: "patch",
      path: "/clients/:id",
      tag,
      summary: "Update a client or its passport",
      description: "Only the fields you send change. Sending passportFields replaces all of them.",
      params: IdParamsSchema,
      body: ClientUpdateSchema,
      response: ClientSchema,
      errors: {
        400: "Invalid input, the group can't be used, or the name or group of a built-in client was changed (`built_in_client`).",
        404: "The client does not exist.",
      },
    },
    ({ params, body }) => updateClient(db, params.id, body),
  );

  softDeleteRoutes(api, {
    db,
    path: "/clients",
    tag,
    noun: "client",
    schema: ClientSchema,
    setDeleted: (id, deleted) => setClientDeleted(db, id, deleted),
    describe: (client) => ({ name: `Client "${client.name}"` }),
    whatHappens: "Its projects are hidden with it, and its tasks keep it.",
  });
}
