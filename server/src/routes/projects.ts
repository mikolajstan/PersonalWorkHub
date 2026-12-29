import { z } from "zod";
import {
  IdParamsSchema,
  IdQuerySchema,
  IncludeDeletedSchema,
  ProjectCreateSchema,
  ProjectListSchema,
  ProjectSchema,
  ProjectUpdateSchema,
} from "@workhub/shared";
import type { Db } from "../db";
import { defineRoute, type ApiContext } from "../http/route";
import {
  createProject,
  getProject,
  listProjects,
  setProjectDeleted,
  updateProject,
} from "../services/projects";
import { logProjectAdded, logProjectUpdate, named } from "../services/change-log";
import { softDeleteRoutes } from "./soft-delete";

export function projectRoutes(api: ApiContext, { db }: { db: Db }): void {
  const tag = "Projects";

  defineRoute(
    api,
    {
      method: "get",
      path: "/projects",
      tag,
      summary: "List projects",
      query: z.object({
        clientId: IdQuerySchema.optional().meta({ description: "Only this client's projects." }),
        includeDeleted: IncludeDeletedSchema,
      }),
      response: ProjectListSchema,
    },
    ({ query }) => {
      const items = listProjects(db, {
        clientId: query.clientId,
        includeDeleted: query.includeDeleted === "true",
      });
      return { items, total: items.length };
    },
  );

  defineRoute(
    api,
    {
      method: "post",
      path: "/projects",
      tag,
      summary: "Create a project for a client",
      body: ProjectCreateSchema,
      response: ProjectSchema,
      status: 201,
    },
    ({ body }) => {
      const project = createProject(db, body);
      logProjectAdded(project);
      return project;
    },
  );

  defineRoute(
    api,
    {
      method: "get",
      path: "/projects/:id",
      tag,
      summary: "Get one project",
      params: IdParamsSchema,
      response: ProjectSchema,
      errors: { 404: "The project does not exist." },
    },
    ({ params }) => getProject(db, params.id),
  );

  defineRoute(
    api,
    {
      method: "patch",
      path: "/projects/:id",
      tag,
      summary: "Update a project or its passport",
      description: "Only the fields you send change. Sending passportFields replaces all of them.",
      params: IdParamsSchema,
      body: ProjectUpdateSchema,
      response: ProjectSchema,
      errors: { 404: "The project does not exist." },
    },
    ({ params, body }) => {
      const before = getProject(db, params.id);
      const project = updateProject(db, params.id, body);
      logProjectUpdate(before, project);
      return project;
    },
  );

  softDeleteRoutes(api, {
    db,
    path: "/projects",
    tag,
    noun: "project",
    schema: ProjectSchema,
    get: (id) => getProject(db, id),
    setDeleted: (id, deleted) => setProjectDeleted(db, id, deleted),
    describe: (project) => ({ name: `Project "${project.name}"` }),
    whatHappens: "Its tasks keep it.",
    log: { kind: "project", subject: (project) => named(project.id, project.name) },
  });
}
