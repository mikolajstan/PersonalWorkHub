import { z } from "zod";
import {
  IdParamsSchema,
  IncludeDeletedSchema,
  TagCreateSchema,
  TagListSchema,
  TagSchema,
  TagUpdateSchema,
  type Tag,
} from "@workhub/shared";
import type { Db } from "../db";
import { defineRoute, type ApiContext } from "../http/route";
import {
  createTag,
  findTagByName,
  getTag,
  listTags,
  setTagDeleted,
  updateTag,
} from "../services/tags";
import { logChangeOf, logUpdate, named, type LoggedField } from "../services/change-log";
import { softDeleteRoutes } from "./soft-delete";

export function tagRoutes(api: ApiContext, { db }: { db: Db }): void {
  const tag = "Tags";
  const loggedFields: LoggedField<Tag>[] = [
    { key: "name", label: "Name" },
    { key: "color", label: "Colour" },
  ];

  defineRoute(
    api,
    {
      method: "get",
      path: "/tags",
      tag,
      summary: "List tags",
      query: z.object({ includeDeleted: IncludeDeletedSchema }),
      response: TagListSchema,
    },
    ({ query }) => {
      const items = listTags(db, { includeDeleted: query.includeDeleted === "true" });
      return { items, total: items.length };
    },
  );

  defineRoute(
    api,
    {
      method: "post",
      path: "/tags",
      tag,
      summary: "Create a tag",
      description:
        "Usually not needed: saving a task with tag names creates missing tags. If a deleted tag has the same name, it is restored instead.",
      body: TagCreateSchema,
      response: TagSchema,
      status: 201,
      errors: { 409: "A tag with this name already exists." },
    },
    ({ body }) => {
      // A deleted tag with the same name comes back instead of a new one.
      const restored = findTagByName(db, body.name) !== undefined;
      const item = createTag(db, body);
      logChangeOf("tag", named(item.id, item.name), restored ? "Restored" : "Added");
      return item;
    },
  );

  defineRoute(
    api,
    {
      method: "patch",
      path: "/tags/:id",
      tag,
      summary: "Rename or recolour a tag",
      params: IdParamsSchema,
      body: TagUpdateSchema,
      response: TagSchema,
      errors: { 404: "The tag does not exist.", 409: "Another tag has this name." },
    },
    ({ params, body }) => {
      const before = getTag(db, params.id);
      const item = updateTag(db, params.id, body);
      logUpdate("tag", named(item.id, item.name), before, item, loggedFields);
      return item;
    },
  );

  softDeleteRoutes(api, {
    db,
    path: "/tags",
    tag,
    noun: "tag",
    schema: TagSchema,
    get: (id) => getTag(db, id),
    setDeleted: (id, deleted) => setTagDeleted(db, id, deleted),
    describe: (tag) => ({ name: `Tag "${tag.name}"` }),
    whatHappens: "It disappears from tasks until it's restored.",
    log: { kind: "tag", subject: (item) => named(item.id, item.name) },
  });
}
