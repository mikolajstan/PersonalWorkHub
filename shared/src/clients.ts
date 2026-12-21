import { z } from "zod";
import { IdSchema, listOf, TimestampSchema } from "./common";

/** One custom line of a passport, e.g. "Hosting: OVH". */
export const PassportFieldSchema = z
  .object({
    label: z.string().trim().min(1).max(100).meta({ example: "Hosting" }),
    value: z.string().max(2000).meta({ example: "OVH, VPS 2" }),
  })
  .meta({ id: "PassportField" });
export type PassportField = z.infer<typeof PassportFieldSchema>;

/** The passport part shared by clients and projects, as the API returns it. */
const passportOutput = {
  domain: z.string().nullable(),
  workFolder: z.string().nullable().meta({
    description:
      "The folder on this computer where an agent starts when a task is sent to it (Send to agent), absolute or starting with ~. A project's folder wins over its client's.",
    example: "~/work/acme.com",
  }),
  guidelines: z.string().nullable().meta({ description: "How to work with them, in Markdown." }),
  passportFields: z.array(PassportFieldSchema),
};

/** The passport part of create and update requests. Every field is optional. */
const passportInput = {
  domain: z
    .string()
    .trim()
    .max(255)
    .nullable()
    .optional()
    .meta({ description: "Main domain or website.", example: "example.com" }),
  workFolder: z.string().trim().max(4096).nullable().optional().meta({
    description:
      "Where an agent starts when a task of this client or project is sent to it: a folder on this computer, absolute or starting with ~. A project's folder wins over its client's. The server doesn't check that it exists until an agent starts there.",
    example: "~/work/acme.com",
  }),
  guidelines: z
    .string()
    .max(20_000)
    .nullable()
    .optional()
    .meta({ description: "How to work with them, in Markdown." }),
  passportFields: z
    .array(PassportFieldSchema)
    .max(100)
    .optional()
    .meta({ description: "Custom passport lines. Sending them replaces all existing ones." }),
};

const clientName = z.string().trim().min(1).max(200).meta({ example: "Acme" });
const projectName = z.string().trim().min(1).max(200).meta({ example: "acme.com redesign" });

// ---------------------------------------------------------------------------
// Clients
// ---------------------------------------------------------------------------

export const ClientSchema = z
  .object({
    id: IdSchema,
    name: z.string(),
    groupId: IdSchema.nullable(),
    builtIn: z.boolean().meta({
      description:
        "The group's own client, for work for the group itself, e.g. \"Netivo (internal)\". Every group has one, made with the group. It's named after its group and stays in it, so its name and group can't be changed (error `built_in_client`). It can be deleted and restored like any client.",
    }),
    ...passportOutput,
    projectCount: z.number().int().meta({ description: "Projects not marked as deleted." }),
    openTaskCount: z.number().int().meta({ description: "Top-level tasks still to do." }),
    deletedAt: TimestampSchema.nullable(),
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
  })
  .meta({ id: "Client" });
export type Client = z.infer<typeof ClientSchema>;

export const ClientCreateSchema = z
  .object({ name: clientName, groupId: IdSchema.nullable().optional(), ...passportInput })
  .meta({ id: "ClientCreate" });
export type ClientCreate = z.infer<typeof ClientCreateSchema>;

export const ClientUpdateSchema = z
  .object({
    name: clientName.optional(),
    groupId: IdSchema.nullable().optional(),
    ...passportInput,
  })
  .meta({ id: "ClientUpdate" });
export type ClientUpdate = z.infer<typeof ClientUpdateSchema>;

export const ClientListSchema = listOf(ClientSchema, "ClientList");
export type ClientList = z.infer<typeof ClientListSchema>;

// ---------------------------------------------------------------------------
// Projects
// ---------------------------------------------------------------------------

export const ProjectSchema = z
  .object({
    id: IdSchema,
    clientId: IdSchema,
    name: z.string(),
    ...passportOutput,
    openTaskCount: z.number().int().meta({ description: "Top-level tasks still to do." }),
    deletedAt: TimestampSchema.nullable(),
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
  })
  .meta({ id: "Project" });
export type Project = z.infer<typeof ProjectSchema>;

export const ProjectCreateSchema = z
  .object({ clientId: IdSchema, name: projectName, ...passportInput })
  .meta({ id: "ProjectCreate" });
export type ProjectCreate = z.infer<typeof ProjectCreateSchema>;

export const ProjectUpdateSchema = z
  .object({ name: projectName.optional(), ...passportInput })
  .meta({ id: "ProjectUpdate" });
export type ProjectUpdate = z.infer<typeof ProjectUpdateSchema>;

export const ProjectListSchema = listOf(ProjectSchema, "ProjectList");
export type ProjectList = z.infer<typeof ProjectListSchema>;
