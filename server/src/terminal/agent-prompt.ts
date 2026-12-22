import { PLAN_LABEL, STARTING_PROMPT_LABELS } from "@workhub/shared";

// The first message claude gets when a task is sent to it (Send to agent). It is typed into a
// shell as one line, so it's short, has no line breaks, and doesn't carry what the task needs
// done: that is in the task's note labelled "Starting prompt" (or "Initial prompt"), which claude
// reads with the Work Hub tools, or through the API, like the rest of the task. The note says
// whether to go ahead or wait, so the message doesn't: only a task with no such note is planned first, or one sent with "plan"
// (the pop-up's Plan first), which asks for a plan whatever the note says. It spells out how to
// load the guidelines too, because the work-hub-task skill belongs to this app's folder, and the
// agent often starts in a client's.

export interface AgentPromptOptions {
  taskId: number;
  /** The task's earlier chat is resumed, not a new one started. */
  resumed: boolean;
  /** Plan first: write the plan as a note and wait for approval, whatever the prompt note says. */
  plan?: boolean;
  /** The chat got the app's MCP server, so it has tools for the task. */
  tools: boolean;
}

/** What to say, as one line of plain text (quoted for the shell by the caller). */
export function agentPrompt({ taskId, resumed, plan = false, tools }: AgentPromptOptions): string {
  const task = `Work Hub task #${taskId}`;
  const labels = STARTING_PROMPT_LABELS.map((label) => `"${label}"`).join(" or ");
  const intro = resumed
    ? `Continue working on ${task}. Read the task again first, in case something changed.`
    : `Work on ${task}.`;
  // $WORKHUB_API_URL is in the terminal's environment, and the shell tool of claude expands it.
  const agent = `claude-agent (task #${taskId})`;
  const load = tools
    ? `Load how to work on it with the Work Hub tools (the MCP server work-hub): read the agent ` +
      `guidelines with get_guidelines and the task with get_task, which brings the guidelines of its ` +
      `client and project, the more specific ones winning. Make changes to the task with those tools ` +
      `too. If they don't answer, use the API at $WORKHUB_API_URL instead (its openapi.json ` +
      `describes it) and send a User-Agent of ${agent} with every request.`
    : `Load how to work on it with the work-hub-task skill if you have it; otherwise read the agent guidelines ` +
      `(GET $WORKHUB_API_URL/settings, field agentGuidelines), the task (GET $WORKHUB_API_URL/tasks/${taskId}) ` +
      `and the guidelines of its client and project, the more specific ones winning, and send a User-Agent of ` +
      `${agent} with every request.`;
  if (plan) {
    // The prompt note, if there is one, says what the plan is for; the plan comes before any of it.
    const planned =
      `What I want done is in the note labelled ${labels} on the task, if it has one (its newest entry; older ones are earlier prompts). ` +
      `Don't do it yet, whatever that note says about going ahead: this time I want your plan first. ` +
      `Read the task, write your plan as a note labelled "${PLAN_LABEL}" on it (add an entry if it has one already), ` +
      `and wait for my approval before changing anything.`;
    return [intro, load, planned].join(" ");
  }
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
