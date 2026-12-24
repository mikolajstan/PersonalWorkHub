import { PLAN_LABEL, SHARED_INSTRUCTIONS_LABEL, STARTING_PROMPT_LABELS } from "@workhub/shared";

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

const labels = STARTING_PROMPT_LABELS.map((label) => `"${label}"`).join(" or ");
/** How to read the prompt note. Its entries are listed newest first, in the app and the API. */
const entries =
  "its first entry, the oldest one, is the prompt; the later ones correct it or add to it, so read " +
  "them all, and the newer one wins";

/** How to load the guidelines and the task. `$WORKHUB_API_URL` is in the terminal's environment. */
function loading(tools: boolean, task: string, id: string, agent: string): string {
  return tools
    ? `Load how to work on it with the Work Hub tools (the MCP server work-hub): read the agent ` +
        `guidelines with get_guidelines and ${task} with get_task, which brings the guidelines of its ` +
        `client and project, the more specific ones winning. Make changes to the task with those tools ` +
        `too. If they don't answer, use the API at $WORKHUB_API_URL instead (its openapi.json ` +
        `describes it) and send a User-Agent of ${agent} with every request.`
    : `Load how to work on it with the work-hub-task skill if you have it; otherwise read the agent guidelines ` +
        `(GET $WORKHUB_API_URL/settings, field agentGuidelines), ${task} (GET $WORKHUB_API_URL/tasks/${id}) ` +
        `and the guidelines of its client and project, the more specific ones winning, and send a User-Agent of ` +
        `${agent} with every request.`;
}

/** What to say, as one line of plain text (quoted for the shell by the caller). */
export function agentPrompt({ taskId, resumed, plan = false, tools }: AgentPromptOptions): string {
  const task = `Work Hub task #${taskId}`;
  const intro = resumed
    ? `Continue working on ${task}. Read the task again first, in case something changed.`
    : `Work on ${task}.`;
  const load = loading(tools, "the task", String(taskId), `claude-agent (task #${taskId})`);
  if (plan) {
    // The prompt note, if there is one, says what the plan is for; the plan comes before any of it.
    const planned =
      `What I want done is in the note labelled ${labels} on the task, if it has one (${entries}). ` +
      `Don't do it yet, whatever that note says about going ahead: this time I want your plan first. ` +
      `Read the task, write your plan as a note labelled "${PLAN_LABEL}" on it (add an entry if it has one already), ` +
      `and wait for my approval before changing anything.`;
    return [intro, load, planned].join(" ");
  }
  const prompt =
    `What I want done is in the note labelled ${labels} on the task (${entries}). ` +
    (resumed
      ? `If that changed since you last read it, follow the new one; otherwise carry on, and wait for me wherever it says to.`
      : `Do what it says, and wait for me wherever it says to.`);
  const without =
    `If the task has no such note, don't change anything yet: read the task, write your plan as a note ` +
    `labelled "${PLAN_LABEL}" on it, and wait for my approval.`;
  return [intro, load, prompt, without].join(" ");
}

export interface BatchPromptOptions {
  /** The tasks in the order to do them. */
  tasks: { id: number; plan: boolean }[];
  /** The first task has a note with what counts for all of them. */
  sharedInstructions: boolean;
  tools: boolean;
}

/** The same for several tasks sent to one agent, which does them one after another. */
export function batchPrompt({ tasks, sharedInstructions, tools }: BatchPromptOptions): string {
  const list = tasks.map(({ id, plan }) => `#${id}${plan ? " (plan first)" : ""}`).join(", ");
  const shared = sharedInstructions
    ? `What counts for all of them is in the note labelled "${SHARED_INSTRUCTIONS_LABEL}" on task #${tasks[0]!.id} ` +
      `(its newest entry): read it before you start; it wins over a task's own note. `
    : "";
  return (
    `Work on these Work Hub tasks, one after another, in this order: ${list}. ` +
    `${loading(tools, "each task", "<id>", "claude-agent (task #<id>), with the task you're on,")} ` +
    shared +
    `What I want done on a task is in its note labelled ${labels} (${entries}). ` +
    `Do what it says, wait for me wherever it says to, then go on to the next task. ` +
    `A task marked (plan first), or with no such note, isn't to be changed yet: write your plan as a note ` +
    `labelled "${PLAN_LABEL}" on it and go on to the next one. Once you've been through them all, ` +
    `tell me what's done and which plans wait for my approval.`
  );
}
