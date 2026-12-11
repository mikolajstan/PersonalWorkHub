import { z } from "zod";
import {
  GroupCreateSchema,
  GroupListSchema,
  GroupSchema,
  GroupUpdateSchema,
  type Group,
  IdParamsSchema,
  IncludeDeletedSchema,
} from "@workhub/shared";
import type { Db } from "../db";
import { defineRoute, type ApiContext } from "../http/route";
import {
  createGroup,
  findGroupByName,
  getGroup,
  listGroups,
  setGroupDeleted,
  updateGroup,
} from "../services/groups";
import { logChangeOf, logUpdate, named, type LoggedField } from "../services/change-log";
import { softDeleteRoutes } from "./soft-delete";

export function groupRoutes(api: ApiContext, { db }: { db: Db }): void {
  const tag = "Groups";
  const loggedFields: LoggedField<Group>[] = [
    { key: "name", label: "Name" },
    { key: "color", label: "Colour" },
  ];

  defineRoute(
    api,
    {
      method: "get",
      path: "/groups",
      tag,
      summary: "List client groups",
      query: z.object({ includeDeleted: IncludeDeletedSchema }),
      response: GroupListSchema,
    },
    ({ query }) => {
      const items = listGroups(db, { includeDeleted: query.includeDeleted === "true" });
      return { items, total: items.length };
    },
  );

  defineRoute(
    api,
    {
      method: "post",
      path: "/groups",
      tag,
      summary: "Create a client group",
      description:
        'The group comes with its built-in client, for work for the group itself ("Netivo (internal)"). If a deleted group has the same name, it is restored instead.',
      body: GroupCreateSchema,
      response: GroupSchema,
      status: 201,
      errors: { 409: "A group with this name already exists." },
    },
    ({ body }) => {
      // A deleted group with the same name comes back instead of a new one.
      const restored = findGroupByName(db, body.name) !== undefined;
      const group = createGroup(db, body);
      logChangeOf("group", named(group.id, group.name), restored ? "Restored" : "Added");
      return group;
    },
  );

  defineRoute(
    api,
    {
      method: "patch",
      path: "/groups/:id",
      tag,
      summary: "Rename, recolour or reorder a client group",
      description: "Renaming a group renames its built-in client too.",
      params: IdParamsSchema,
      body: GroupUpdateSchema,
      response: GroupSchema,
      errors: { 404: "The group does not exist.", 409: "Another group has this name." },
    },
    ({ params, body }) => {
      const before = getGroup(db, params.id);
      const group = updateGroup(db, params.id, body);
      logUpdate("group", named(group.id, group.name), before, group, loggedFields);
      return group;
    },
  );

  softDeleteRoutes(api, {
    db,
    path: "/groups",
    tag,
    noun: "group",
    schema: GroupSchema,
    get: (id) => getGroup(db, id),
    setDeleted: (id, deleted) => setGroupDeleted(db, id, deleted),
    describe: (group) => ({ name: `Group "${group.name}"` }),
    whatHappens:
      "Its built-in client is deleted with it. Its other clients keep it, and show as ungrouped until it's restored.",
    log: { kind: "group", subject: (group) => named(group.id, group.name) },
  });
}
