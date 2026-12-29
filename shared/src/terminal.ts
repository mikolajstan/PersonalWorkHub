import { z } from "zod";
import { IdSchema, TimestampSchema } from "./common";

// The terminal module: shells on this computer, opened from the button in the app's top bar. Each
// one starts `claude` (or the command set with TERMINAL_COMMAND in .env), so you can steer agents
// from the app. The browser talks to them over a WebSocket at /api/terminal, with the messages
// below. Several can be open at once, one per claude chat.

export const TerminalStatusSchema = z
  .object({
    enabled: z.boolean().meta({
      description:
        "Whether the terminal module is switched on in Settings. When off, it can't open.",
    }),
    available: z.boolean().meta({
      description:
        "Whether this computer can run it. It needs node-pty, which npm installs with the app.",
    }),
    unavailableReason: z.string().nullable().meta({
      description: "Why it can't run here, when available is false.",
    }),
    running: z.number().int().meta({ description: "How many terminals are running right now." }),
    folder: z.string().meta({
      description:
        "The folder terminals start in unless you pick another (TERMINAL_FOLDER in .env).",
      example: "/Users/me/PersonalWorkHub",
    }),
    command: z.string().meta({
      description:
        "What a terminal runs when it opens (TERMINAL_COMMAND in .env). Empty means just the shell.",
      example: "claude",
    }),
    chats: z.boolean().meta({
      description:
        "Whether the command is claude, so terminals can resume claude chats (GET /api/terminal/chats).",
    }),
  })
  .meta({ id: "TerminalStatus", description: "The terminal module." });
export type TerminalStatus = z.infer<typeof TerminalStatusSchema>;

export const TerminalChatSchema = z
  .object({
    id: z.string().meta({ description: "claude's session id.", example: "3f2c…" }),
    title: z.string().meta({
      description: "claude's summary of the chat, or its first message.",
      example: "Add a timer to tasks",
    }),
    updatedAt: TimestampSchema.meta({ description: "When the chat last changed." }),
  })
  .meta({ id: "TerminalChat", description: "A claude chat started in the terminal's folder." });
export type TerminalChat = z.infer<typeof TerminalChatSchema>;

export const TerminalChatListSchema = z
  .object({ items: z.array(TerminalChatSchema) })
  .meta({ id: "TerminalChatList" });

export const TerminalChatQuerySchema = z.object({
  folder: z.string().max(4096).optional().meta({
    description:
      "The folder whose chats to list, absolute or starting with ~. Without it, the terminal's usual folder.",
    example: "~/work/website",
  }),
});
export type TerminalChatList = z.infer<typeof TerminalChatListSchema>;

/** One open terminal. */
export interface TerminalSessionInfo {
  id: string;
  /** The claude chat it runs, when the command is claude. */
  chatId: string | null;
  /** The folder it runs in. */
  folder: string;
  /** Other folders claude was given (--add-dir). */
  addDirs: string[];
  running: boolean;
  /** The shell's exit code once it ended (null while running, or when it was stopped). */
  exitCode: number | null;
  startedAt: string;
}

/** The most terminals open at once. */
export const TERMINAL_MAX_SESSIONS = 8;

/** The longest first message a new chat can be given, in characters. */
export const TERMINAL_PROMPT_MAX = 20_000;

/** Sizes the browser may ask for, in characters. */
const cols = z.number().int().min(2).max(1000);
const rows = z.number().int().min(2).max(500);
const sessionId = z.string().min(1).max(100);
/** A folder on this computer: absolute, or starting with ~. The server checks that it exists. */
const folderPath = z.string().trim().min(1).max(4096);

/**
 * The labels of the note that holds what an agent is asked to do when a task is sent to it. The
 * first is the one the app creates; a note with the other counts too.
 */
export const STARTING_PROMPT_LABELS = ["Starting prompt", "Initial prompt"] as const;
export const STARTING_PROMPT_LABEL = STARTING_PROMPT_LABELS[0];
/** Whether a note's label is one of the prompt's (the case and the spaces around it don't count). */
export const isPromptLabel = (label: string) =>
  STARTING_PROMPT_LABELS.some((prompt) => prompt.toLowerCase() === label.trim().toLowerCase());
/**
 * The label of the note, on the first of several tasks sent to an agent together, with what counts
 * for all of them. Its newest entry is the latest batch's.
 */
export const SHARED_INSTRUCTIONS_LABEL = "Shared instructions";
/** The most tasks sent to one agent together. */
export const AGENT_BATCH_MAX = 20;
/** The label of the note an agent writes its plan in, when the task has no prompt. */
export const PLAN_LABEL = "Plan";

/** The models a new claude chat can start with, as claude's `--model` knows them. */
export const AGENT_MODELS = ["opus", "sonnet", "haiku"] as const;
export const AgentModelSchema = z.enum(AGENT_MODELS);
export type AgentModel = z.infer<typeof AgentModelSchema>;

/** How much a claude chat thinks before it answers, as claude's `--effort` knows it. */
export const AGENT_EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;
export const AgentEffortSchema = z.enum(AGENT_EFFORTS);
export type AgentEffort = z.infer<typeof AgentEffortSchema>;

/** What the browser sends over the WebSocket. */
export const TerminalClientMessageSchema = z.discriminatedUnion("type", [
  /**
   * Open a new terminal: a new claude chat, or `resume` an earlier one. It runs in `folder`, or the
   * terminal's usual folder. A new claude chat may also reach the folders in `addDirs`.
   */
  z.object({
    type: z.literal("open"),
    cols,
    rows,
    resume: z
      .string()
      .regex(/^[\w-]{1,100}$/)
      .optional(),
    folder: folderPath.optional(),
    addDirs: z.array(folderPath).max(20).optional(),
    /** The model a new claude chat starts with (`claude --model`). Without it, claude's default. */
    model: AgentModelSchema.optional(),
    /**
     * The effort a new claude chat runs at (`claude --effort`). Without it, claude's default. A
     * task keeps it with its chat, and the chat is resumed at it: claude forgets it when it ends.
     */
    effort: AgentEffortSchema.optional(),
    /** The first message of a new claude chat. Not used with `resume` or with tasks. */
    prompt: z.string().trim().max(TERMINAL_PROMPT_MAX).optional(),
    /**
     * Mark the folder (and `addDirs`) as trusted in claude's own settings first, so claude
     * doesn't ask whether to trust it. Only for a claude chat.
     */
    trust: z.boolean().optional(),
    /**
     * Send a task to an agent: a claude chat that works on it, as the task's note labelled
     * "Starting prompt" or "Initial prompt" says (STARTING_PROMPT_LABELS). It starts in the task's
     * project's or client's work folder (or `folder`), and resumes the task's earlier chat unless
     * `newChat`. `resume` isn't used with it. With `plan`, the agent first writes its plan as a
     * note labelled "Plan" and waits for approval, whatever the prompt note says to do.
     */
    taskId: IdSchema.optional(),
    newChat: z.boolean().optional(),
    plan: z.boolean().optional(),
    /**
     * Send several tasks to one agent, in place of `taskId`: always a new chat, which does them in
     * this order, each as its own prompt note says. Those with `plan` are planned first. It starts
     * in the first task's work folder (or `folder`), and reaches the others' work folders too.
     */
    tasks: z
      .array(z.object({ id: IdSchema, plan: z.boolean().optional() }))
      .min(1)
      .max(AGENT_BATCH_MAX)
      .refine((tasks) => new Set(tasks.map((task) => task.id)).size === tasks.length)
      .optional(),
    /** The first of `tasks` has a note labelled "Shared instructions" for all of them. */
    sharedInstructions: z.boolean().optional(),
  }),
  /** Keys you typed or text you pasted. */
  z.object({ type: z.literal("input"), sessionId, data: z.string().max(1_000_000) }),
  /** The terminal's size changed. */
  z.object({ type: z.literal("resize"), sessionId, cols, rows }),
  /** Close a terminal: ends what runs in it, and takes it off the list. */
  z.object({ type: z.literal("close"), sessionId }),
]);
export type TerminalClientMessage = z.infer<typeof TerminalClientMessageSchema>;

/** What the server sends over the WebSocket. */
export type TerminalServerMessage =
  /** The open terminals. Sent first, and again whenever one opens, ends or closes. */
  | { type: "sessions"; sessions: TerminalSessionInfo[] }
  /** What a terminal shows so far. Sent for each one when you connect, and when one opens. */
  | { type: "snapshot"; sessionId: string; output: string }
  /** The terminal you asked for with "open" is this one. */
  | { type: "opened"; sessionId: string }
  /** Text a terminal printed. */
  | { type: "output"; sessionId: string; data: string }
  /** Something went wrong, e.g. the folder doesn't exist. */
  | { type: "error"; message: string }
  /** Something other than this page changed data through the API (claude, a script): reload it. */
  | { type: "changed" };

/**
 * Header the web app adds to its own requests. Changes without it came from somewhere else, like
 * claude in the terminal, and make the open pages reload their data.
 */
export const APP_CLIENT_HEADER = "X-Work-Hub-Client";

/**
 * How an agent names itself in the User-Agent header of its requests, followed by the task it
 * works on: `claude-agent (task #72)`. The server log then says which changes an agent made, and
 * for which task. The agent guidelines (Settings) ask agents to send it.
 */
export const AGENT_USER_AGENT = "claude-agent";

/**
 * The same for an agent that comes through the MCP server and isn't claude, followed by its name:
 * `mcp-agent cursor (task #72)`. The server writes this itself (server/src/mcp/agent-name.ts).
 */
export const MCP_AGENT_NAME = "mcp-agent";

/** Whether a change's sender (as the history and the log name it) is an agent. */
export function isAgentSender(sender: string | null | undefined): boolean {
  return [AGENT_USER_AGENT, MCP_AGENT_NAME].some((name) => sender?.startsWith(name));
}
