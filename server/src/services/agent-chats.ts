import { eq } from "drizzle-orm";
import type { AgentChat } from "@workhub/shared";
import type { Db, DbOrTx } from "../db";
import { agentChats, clients, projects, tasks } from "../db/schema";
import { blankToNull } from "../lib/text";
import { nowIso } from "../lib/time";

// Send to agent: what the terminal needs to know about a task to start an agent on it, and the
// claude chat the task was sent to, kept so that sending it again resumes the chat.

/** The chat a task was sent to, or null. */
export function getAgentChat(db: DbOrTx, taskId: number): AgentChat | null {
  const row = db.select().from(agentChats).where(eq(agentChats.taskId, taskId)).get();
  return row ? { chatId: row.chatId, folder: row.folder, startedAt: row.createdAt } : null;
}

/** Keeps the chat a task was sent to. A different chat than before replaces it, new from now. */
export function rememberAgentChat(db: Db, taskId: number, chatId: string, folder: string): void {
  const existing = db.select().from(agentChats).where(eq(agentChats.taskId, taskId)).get();
  if (!existing) {
    db.insert(agentChats).values({ taskId, chatId, folder }).run();
  } else if (existing.chatId !== chatId) {
    db.update(agentChats)
      .set({ chatId, folder, createdAt: nowIso(), updatedAt: nowIso() })
      .where(eq(agentChats.taskId, taskId))
      .run();
  } else {
    db.update(agentChats).set({ updatedAt: nowIso() }).where(eq(agentChats.taskId, taskId)).run();
  }
}

/** What the terminal asks about a task to send it to an agent. */
export interface AgentTask {
  id: number;
  title: string;
  agentAllowed: boolean;
  /** The project's work folder, else its client's, else null: the terminal's usual folder. */
  workFolder: string | null;
  chat: AgentChat | null;
}

/** The task as the terminal needs it, or null when there's no such task. */
export function getAgentTask(db: DbOrTx, taskId: number): AgentTask | null {
  const task = db.select().from(tasks).where(eq(tasks.id, taskId)).get();
  if (!task) return null;
  const project = task.projectId
    ? db.select().from(projects).where(eq(projects.id, task.projectId)).get()
    : undefined;
  const clientId = task.clientId ?? project?.clientId;
  const client = clientId
    ? db.select().from(clients).where(eq(clients.id, clientId)).get()
    : undefined;
  return {
    id: task.id,
    title: task.title,
    agentAllowed: task.agentAllowed,
    workFolder: blankToNull(project?.workFolder) ?? blankToNull(client?.workFolder) ?? null,
    chat: getAgentChat(db, taskId),
  };
}
