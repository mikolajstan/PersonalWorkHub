import { PLAN_LABEL, STARTING_PROMPT_LABELS } from "@workhub/shared";

// The first message claude gets when a task is sent to it (Send to agent). It is typed into a
// shell as one line, so it's short, has no line breaks, and doesn't carry what the task needs
// done: that is in the task's note labelled "Starting prompt" (or "Initial prompt"), which claude
// reads through the API like the rest of the task. The note says whether to go ahead or wait, so
// the message doesn't: only a task with no such note is planned first. It spells out how to load
// the guidelines too, because the work-hub-task skill belongs to this app's folder, and the agent
// often starts in a client's.

export interface AgentPromptOptions {
  taskId: number;
  /** The task's earlier chat is resumed, not a new one started. */
  resumed: boolean;
}

/** What to say, as one line of plain text (quoted for the shell by the caller). */
export function agentPrompt({ taskId, resumed }: AgentPromptOptions): string {
  const task = `Work Hub task #${taskId}`;
  const labels = STARTING_PROMPT_LABELS.map((label) => `"${label}"`).join(" or ");
  const intro = resumed
    ? `Continue working on ${task}. Read the task again first, in case something changed.`
    : `Work on ${task}.`;
  // $WORKHUB_API_URL is in the terminal's environment, and the shell tool of claude expands it.
  const load =
    `Load how to work on it with the work-hub-task skill if you have it; otherwise read the agent guidelines ` +
    `(GET $WORKHUB_API_URL/settings, field agentGuidelines), the task (GET $WORKHUB_API_URL/tasks/${taskId}) ` +
    `and the guidelines of its client and project, the more specific ones winning, and send a User-Agent of ` +
    `claude-agent (task #${taskId}) with every request.`;
  const prompt = resumed
    ? `What I want done is in the note labelled ${labels} on the task (its newest entry; older ones are earlier prompts). ` +
      `If that changed since you last read it, follow the new one; otherwise carry on, and wait for me wherever it says to.`
    : `What I want done is in the note labelled ${labels} on the task (its newest entry; older ones are earlier prompts). ` +
      `Do what it says, and wait for me wherever it says to.`;
  const without =
    `If the task has no such note, don't change anything yet: read the task, write your plan as a note ` +
    `labelled "${PLAN_LABEL}" on it, and wait for my approval.`;
  return [intro, load, prompt, without].join(" ");
}
