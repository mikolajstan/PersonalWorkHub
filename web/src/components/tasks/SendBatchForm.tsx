import {
  Alert,
  Badge,
  Button,
  Checkbox,
  CloseButton,
  Group,
  Paper,
  Stack,
  Text,
  Textarea,
} from "@mantine/core";
import { IconRobot } from "@tabler/icons-react";
import {
  AGENT_BATCH_MAX,
  SHARED_INSTRUCTIONS_LABEL,
  type TaskDetail,
  type TerminalStatus,
} from "@workhub/shared";
import { useState } from "react";
import { useAddNoteEntry, useCreateNote, useUpdateTask } from "../../api/tasks";
import { taskLabel } from "../../lib/format";
import { requestTerminal } from "../../terminal/terminalRequest";
import { SortableList } from "../SortableList";
import { AgentChatFields, agentChatOptions, NEW_AGENT_CHAT } from "./AgentChatFields";
import { promptOf, useSavePrompt } from "./promptNote";
import classes from "./SendToAgent.module.css";
import { FormActions } from "../Buttons";

/** What was chosen for one task. */
interface Choice {
  /** Another prompt; undefined: the note's own. */
  text?: string;
  plan?: boolean;
}

/**
 * Several tasks for one agent, which does them one after another in this order: each from its own
 * prompt note, which can be changed here, or with a plan first, and instructions that count for all
 * of them. In the window that SendToAgent.tsx opens.
 */
export function SendBatchForm({
  tasks: loaded,
  status,
  onClose,
}: {
  /** In the order they were ticked. */
  tasks: TaskDetail[];
  status: TerminalStatus;
  onClose: () => void;
}) {
  const updateTask = useUpdateTask();
  const createNote = useCreateNote();
  const addEntry = useAddNoteEntry();
  const savePrompt = useSavePrompt();
  const [order, setOrder] = useState(() => loaded.map((task) => task.id));
  const [choices, setChoices] = useState<Record<number, Choice>>({});
  const [instructions, setInstructions] = useState("");
  const [chat, setChat] = useState(NEW_AGENT_CHAT);
  const [sending, setSending] = useState(false);

  const byId = new Map(loaded.map((task) => [task.id, task]));
  const tasks = order.flatMap((id) => byId.get(id) ?? []);
  const choose = (id: number, changes: Choice) =>
    setChoices((current) => ({ ...current, [id]: { ...current[id], ...changes } }));
  const textOf = (task: TaskDetail) => choices[task.id]?.text ?? promptOf(task).body;
  // A note that's there can't be emptied here: the agent would still read it.
  const emptied = tasks.filter((task) => promptOf(task).exists && !textOf(task).trim());
  const unmarked = tasks.filter((task) => !task.agentAllowed);
  const earlierChats = tasks.filter((task) => task.agentChat !== null);
  const tooMany = tasks.length > AGENT_BATCH_MAX;
  const canSend = tasks.length > 0 && emptied.length === 0 && !tooMany;

  async function send() {
    if (!canSend || sending) return;
    setSending(true);
    try {
      for (const task of tasks) {
        if (!task.agentAllowed) await updateTask.mutateAsync({ id: task.id, agentAllowed: true });
        await savePrompt(task, textOf(task));
      }
      // Kept as a note on the first task, where the agent reads it.
      const body = instructions.trim();
      const first = tasks[0]!;
      const label = SHARED_INSTRUCTIONS_LABEL;
      const note = first.notes.find((each) => each.label === label);
      if (body && note) await addEntry.mutateAsync({ noteId: note.id, body });
      else if (body) await createNote.mutateAsync({ taskId: first.id, label, body });
      requestTerminal({
        tasks: tasks.map((task) => ({
          id: task.id,
          ...(choices[task.id]?.plan && textOf(task).trim() ? { plan: true } : {}),
        })),
        ...(body ? { sharedInstructions: true } : {}),
        ...agentChatOptions(chat),
      });
      onClose();
    } catch {
      // The reason is shown as a notification; the window stays open with what was typed.
    } finally {
      setSending(false);
    }
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <Stack gap="md">
        <Text size="sm" c="dimmed">
          One agent does them one after another, from the top, in one new chat. Drag a task by its
          grip to change the order.
        </Text>

        <SortableList
          items={tasks}
          gripTop={8}
          onReorder={(next) => setOrder(next.map((task) => task.id))}
          gripLabel={(task) => `Drag #${task.id} to reorder it`}
        >
          {(task) => (
            <BatchTask
              task={task}
              text={textOf(task)}
              plan={choices[task.id]?.plan ?? false}
              onChange={(changes) => choose(task.id, changes)}
              onRemove={
                tasks.length > 1 ? () => setOrder(order.filter((id) => id !== task.id)) : undefined
              }
            />
          )}
        </SortableList>

        <Textarea
          label="Shared instructions"
          description={`What counts for all of them, over their own prompts. Kept as a note called "${SHARED_INSTRUCTIONS_LABEL}" on the first task.`}
          placeholder="One branch for all of them. Wait for my approval before committing."
          autosize
          minRows={2}
          maxRows={10}
          value={instructions}
          onChange={(event) => setInstructions(event.currentTarget.value)}
        />

        {(unmarked.length > 0 || earlierChats.length > 0 || tooMany) && (
          <Alert color={tooMany ? "red" : "blue"} variant="light" py="xs">
            {tooMany && <div>At most {AGENT_BATCH_MAX} tasks go to one agent. Take some off.</div>}
            {unmarked.length > 0 && (
              <div>
                Sending marks {unmarked.map((task) => `#${task.id}`).join(", ")}{" "}
                <b>An agent can do this</b>.
              </div>
            )}
            {earlierChats.length > 0 && (
              <div>
                The new chat takes the place of the earlier one on{" "}
                {earlierChats.map((task) => `#${task.id}`).join(", ")}.
              </div>
            )}
          </Alert>
        )}

        <AgentChatFields
          value={chat}
          onChange={setChat}
          defaultFolder="The first task's work folder"
          folderHint={`Where the agent starts. Leave it empty for the first task's project's or client's work folder, or ${status.folder}. It also gets the other tasks' work folders.`}
        />

        <FormActions className={classes.actions}>
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            loading={sending}
            disabled={!canSend}
            leftSection={<IconRobot size={16} />}
          >
            Send {tasks.length} {tasks.length === 1 ? "task" : "tasks"}
          </Button>
        </FormActions>
      </Stack>
    </form>
  );
}

/** One of the tasks: its prompt, opened to change it, and whether it's planned first. */
function BatchTask({
  task,
  text,
  plan,
  onChange,
  onRemove,
}: {
  task: TaskDetail;
  text: string;
  plan: boolean;
  onChange: (changes: Choice) => void;
  onRemove?: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const prompt = promptOf(task);
  // With no prompt the agent always plans, so there is nothing to choose.
  const planAnyway = !text.trim();
  const changed = text.trim() !== prompt.body.trim();

  return (
    <Paper withBorder px="sm" py={8} radius="md" data-batch-task={task.id}>
      <Group justify="space-between" wrap="nowrap" align="flex-start" gap="xs">
        <Text size="sm" fw={600} lineClamp={2}>
          {taskLabel(task.id, task.title)}
        </Text>
        {onRemove && (
          <CloseButton size="sm" onClick={onRemove} aria-label={`Leave #${task.id} out`} />
        )}
      </Group>
      {editing ? (
        <Textarea
          mt={6}
          size="xs"
          autosize
          minRows={3}
          maxRows={12}
          autoFocus
          aria-label={`Prompt for #${task.id}`}
          placeholder="What the agent should do, and where to wait for you."
          value={text}
          onChange={(event) => onChange({ text: event.currentTarget.value })}
          error={
            prompt.exists && planAnyway
              ? "Write what the agent should do. The note is there already."
              : undefined
          }
        />
      ) : (
        <Text size="xs" c="dimmed" lineClamp={2} mt={2}>
          {planAnyway ? "No starting prompt: the agent writes a plan and goes on." : text}
        </Text>
      )}
      <Group gap="sm" mt={8} wrap="wrap">
        <Checkbox
          size="xs"
          label="Plan first"
          aria-label={`Plan #${task.id} first`}
          checked={plan || planAnyway}
          disabled={planAnyway}
          onChange={(event) => onChange({ plan: event.currentTarget.checked })}
        />
        <Button size="compact-xs" variant="subtle" onClick={() => setEditing(!editing)}>
          {editing ? "Close the prompt" : prompt.exists ? "Change the prompt" : "Write a prompt"}
        </Button>
        {changed && !planAnyway && (
          <Badge size="xs" variant="light">
            {prompt.exists ? "Changed" : "New prompt"}
          </Badge>
        )}
        {prompt.corrections > 0 && (
          <Text size="xs" c="dimmed">
            + {prompt.corrections} later {prompt.corrections === 1 ? "entry" : "entries"}
          </Text>
        )}
      </Group>
    </Paper>
  );
}
