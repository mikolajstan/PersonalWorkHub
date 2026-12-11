import { z } from "zod";
import {
  ClientCreateSchema,
  ClientListSchema,
  ClientSchema,
  ClientUpdateSchema,
  IdParamsSchema,
  type Client,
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
import {
  logChangeOf,
  logUpdate,
  named,
  PASSPORT_FIELDS,
  type LoggedField,
} from "../services/change-log";
import { getGroup } from "../services/groups";
import { softDeleteRoutes } from "./soft-delete";

export function clientRoutes(api: ApiContext, { db }: { db: Db }): void {
  const tag = "Clients";
  const loggedFields: LoggedField<Client>[] = [
    { key: "name", label: "Name" },
    {
      key: "groupId",
      label: "Group",
      format: (id) => (id ? named(id as number, getGroup(db, id as number).name) : "none"),
    },
    ...PASSPORT_FIELDS,
  ];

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
    ({ body }) => {
      const client = createClient(db, body);
      logChangeOf("client", named(client.id, client.name), "Added");
      return client;
    },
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
    ({ params, body }) => {
      const before = getClient(db, params.id);
      const client = updateClient(db, params.id, body);
      logUpdate("client", named(client.id, client.name), before, client, loggedFields);
      return client;
    },
  );

  softDeleteRoutes(api, {
    db,
    path: "/clients",
    tag,
    noun: "client",
    schema: ClientSchema,
    get: (id) => getClient(db, id),
    setDeleted: (id, deleted) => setClientDeleted(db, id, deleted),
    describe: (client) => ({ name: `Client "${client.name}"` }),
    whatHappens: "Its projects are hidden with it, and its tasks keep it.",
    log: { kind: "client", subject: (client) => named(client.id, client.name) },
  });
}
