import { z } from "zod";
import { TimestampSchema } from "./common";
import {
  BACKUP_RETENTION_DAYS_MAX,
  BACKUP_RETENTION_DAYS_MIN,
  LOG_RETENTION_DAYS_MAX,
  LOG_RETENTION_DAYS_MIN,
  STUCK_AFTER_DAYS_MAX,
  STUCK_AFTER_DAYS_MIN,
} from "./domain";

const stuckAfterDays = z.number().int().min(STUCK_AFTER_DAYS_MIN).max(STUCK_AFTER_DAYS_MAX).meta({
  description:
    "After how many days without a status change a task counts as stuck, in a status that counts for stuck (In progress and Waiting unless changed).",
  example: 14,
});

/** How much the server log shows. "debug" adds the entries only needed to look into a problem. */
export const LOG_LEVELS = ["info", "debug"] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

const logLevel = z.enum(LOG_LEVELS).meta({
  description:
    "How much the server log shows. debug adds the requests the app makes on its own (health checks, 304 answers), what each change sent, and the size of each answer. It starts at LOG_LEVEL from .env (info if not set) whenever the server starts; a change here lasts until the server restarts.",
  example: "info",
});

const logRetentionDays = z
  .number()
  .int()
  .min(LOG_RETENTION_DAYS_MIN)
  .max(LOG_RETENTION_DAYS_MAX)
  .meta({
    description:
      "How many days of log files the server keeps (one file per day). Older files are deleted when the setting changes and when a new day's file starts.",
    example: 14,
  });

const backupRetentionDays = z
  .number()
  .int()
  .min(BACKUP_RETENTION_DAYS_MIN)
  .max(BACKUP_RETENTION_DAYS_MAX)
  .meta({
    description:
      "How many days of database backups the server keeps. Older copies are deleted after each new backup and when the setting changes, but the newest one is always kept.",
    example: 14,
  });

const terminalEnabled = z.boolean().meta({
  description:
    "Whether the terminal module is on: a button in the top bar that opens shells on this computer running claude, one per chat (see GET /api/terminal). Off, the button is gone and the terminal can't open.",
  example: true,
});

const mcpEnabled = z.boolean().meta({
  description:
    "Whether the MCP server is on: the address where AI apps such as claude reach the Work Hub's tools (see GET /api/mcp). Off, it answers that it's off.",
  example: true,
});

/** The longest agent guidelines the app keeps, in characters. */
export const AGENT_GUIDELINES_MAX = 50_000;

const agentGuidelines = z.string().max(AGENT_GUIDELINES_MAX).meta({
  description:
    "How an agent (claude) works on a task, in Markdown: what to read first, git, branches, delivery, notes and statuses. A client's or project's guidelines override them. Until changed, the app's built-in text.",
});

/** The longest request for the review's summary the app keeps, in characters. */
export const REVIEW_SUMMARY_PROMPT_MAX = 10_000;

const reviewSummaryPrompt = z.string().max(REVIEW_SUMMARY_PROMPT_MAX).meta({
  description:
    "What the review's \"Summarize with agent\" asks the agent to write: how to group, what to put in, the language and the format. The range's time entries and notes are added under it every time. Until changed, the app's built-in text.",
});

/** The longest project setup instructions the app keeps, in characters. */
export const PROJECT_SETUP_PROMPT_MAX = 20_000;

const projectSetupPrompt = z.string().max(PROJECT_SETUP_PROMPT_MAX).meta({
  description:
    "What an agent is told to do when a project is started with Initialize project, in Markdown: what to ask, how to write the proposal, and how to create the project and its tasks. Each one gets a copy, as the Starting prompt of its setup task. Until changed, the app's built-in text.",
});

export const SettingsSchema = z
  .object({
    stuckAfterDays,
    logLevel,
    logRetentionDays,
    backupRetentionDays,
    terminalEnabled,
    mcpEnabled,
    agentGuidelines,
    agentGuidelinesDefault: z.boolean().meta({
      description: "Whether agentGuidelines is the app's built-in text, not changed yet.",
    }),
    reviewSummaryPrompt,
    reviewSummaryPromptDefault: z.boolean().meta({
      description: "Whether reviewSummaryPrompt is the app's built-in text, not changed yet.",
    }),
    projectSetupPrompt,
    projectSetupPromptDefault: z.boolean().meta({
      description: "Whether projectSetupPrompt is the app's built-in text, not changed yet.",
    }),
    updatedAt: TimestampSchema,
  })
  .meta({ id: "Settings", description: "Settings for the whole app." });
export type Settings = z.infer<typeof SettingsSchema>;

export const SettingsUpdateSchema = z
  .object({
    stuckAfterDays: stuckAfterDays.optional(),
    logLevel: logLevel.optional(),
    logRetentionDays: logRetentionDays.optional(),
    backupRetentionDays: backupRetentionDays.optional(),
    terminalEnabled: terminalEnabled.optional(),
    mcpEnabled: mcpEnabled.optional(),
    agentGuidelines: agentGuidelines.nullable().optional().meta({
      description: "New agent guidelines, in Markdown. null goes back to the app's built-in text.",
    }),
    reviewSummaryPrompt: reviewSummaryPrompt.nullable().optional().meta({
      description:
        "New request for the review's summary. null (or an empty text) goes back to the app's built-in text.",
    }),
    projectSetupPrompt: projectSetupPrompt.nullable().optional().meta({
      description:
        "New project setup instructions, in Markdown. null (or an empty text) goes back to the app's built-in text.",
    }),
  })
  .meta({ id: "SettingsUpdate" });
export type SettingsUpdate = z.infer<typeof SettingsUpdateSchema>;
