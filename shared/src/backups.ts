import { z } from "zod";
import { TimestampSchema } from "./common";

export const BackupSchema = z
  .object({
    name: z.string().meta({
      description: "The copy's file name, in the backup folder.",
      example: "workhub-2026-12-20-213015.sqlite",
    }),
    createdAt: TimestampSchema,
    size: z.number().int().min(0).meta({ description: "Size of the file in bytes." }),
  })
  .meta({ id: "Backup", description: "One copy of the database." });
export type Backup = z.infer<typeof BackupSchema>;

export const BackupListSchema = z
  .object({
    enabled: z.boolean().meta({ description: "Whether backups are on." }),
    reason: z.string().nullable().meta({
      description: "Why backups are off, or null when they are on.",
      example: "BACKUP_DIR is empty",
    }),
    folder: z
      .string()
      .nullable()
      .meta({ description: "The folder with the copies, or null if off." }),
    database: z.enum(["live", "dev"]).meta({
      description: "Which database the copies are of: live (npm start) or dev (npm run dev).",
    }),
    retentionDays: z.number().int().meta({
      description: "How many days of copies are kept (the backupRetentionDays setting).",
    }),
    automatic: z.boolean().meta({
      description:
        "Whether a copy is made every day by the server. Only the live database has that; the dev one is only copied on request.",
    }),
    items: z
      .array(BackupSchema)
      .meta({ description: "The copies of this database, newest first." }),
  })
  .meta({ id: "BackupList" });
export type BackupList = z.infer<typeof BackupListSchema>;
