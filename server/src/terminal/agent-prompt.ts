import { PLAN_LABEL, STARTING_PROMPT_LABEL, type AgentMode } from "@workhub/shared";

// The first message claude gets when a task is sent to it (Send to agent). It is typed into a
// shell as one line, so it's short, has no line breaks, and doesn't carry what the task needs
// done: that is in the task's note labelled "Starting prompt", which claude reads through the API
// like the rest of the task. It spells out how to load the guidelines too, because the
// work-hub-task skill belongs to this app's folder, and the agent often starts in a client's.

export interface AgentPromptOptions {
  taskId: number;
  mode: AgentMode;
  /** The task's earlier chat is resumed, not a new one started. */
  resumed: boolean;
}

/** What to say, as one line of plain text (quoted for the shell by the caller). */
export function agentPrompt({ taskId, mode, resumed }: AgentPromptOptions): string {
  const task = `Work Hub task #${taskId}`;
  const intro = resumed
    ? `Continue working on ${task}. Read the task again first, in case something changed.`
    : `Work on ${task}.`;
  // $WORKHUB_API_URL is in the terminal's environment, and the shell tool of claude expands it.
  const load =
    `Load how to work on it with the work-hub-task skill if you have it; otherwise read the agent guidelines ` +
    `(GET $WORKHUB_API_URL/settings, field agentGuidelines), the task (GET $WORKHUB_API_URL/tasks/${taskId}) ` +
    `and the guidelines of its client and project, the more specific ones winning, and send a User-Agent of ` +
    `claude-agent (task #${taskId}) with every request.`;
  const prompt =
    `What I want done is in the note labelled "${STARTING_PROMPT_LABEL}" on the task (its newest entry; older ones ` +
    `are earlier prompts). If the task has no such note, use its description and other notes.`;
  const how = resumed
    ? mode === "start"
      ? `Carry on without waiting for my go.`
      : `If the Starting prompt changed since your plan, update your "${PLAN_LABEL}" note and wait for my go; otherwise carry on.`
    : mode === "start"
      ? `Start right away, without waiting for my go.`
      : `Plan first: write your plan as a note labelled "${PLAN_LABEL}" on the task, then stop and wait for my go ` +
        `before you change any files, start the timer or move the task.`;
  return [intro, load, prompt, how].join(" ");
}
