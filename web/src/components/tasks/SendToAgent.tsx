import {
  ActionIcon,
  Alert,
  Button,
  Checkbox,
  Group,
  Loader,
  Modal,
  Radio,
  Stack,
  Text,
  Textarea,
  TextInput,
  Tooltip,
} from "@mantine/core";
import { IconRobot } from "@tabler/icons-react";
import {
  AGENT_MODES,
  isClosedCategory,
  STARTING_PROMPT_LABEL,
  type AgentMode,
  type Task,
  type TaskDetail,
  type TerminalStatus,
} from "@workhub/shared";
import { useState, type KeyboardEvent } from "react";
import { useClient, useProject } from "../../api/clients";
import { useAddNoteEntry, useCreateNote, useTask, useUpdateTask } from "../../api/tasks";
import { useTerminalStatus } from "../../api/terminal";
import { formatDateTime } from "../../lib/format";
import { requestTerminal } from "../../terminal/terminalRequest";
import classes from "./TaskList.module.css";
import { useOpenTask } from "./useOpenTask";
import { DOCK_FROM } from "./useTaskPanelDock";

/** The modes, as the pop-up words them. */
const MODE_TEXT: Record<AgentMode, { label: string; description: string }> = {
  plan: {
    label: "Plan first, then wait for my go",
    description:
      "The agent reads the task, writes its plan as a note called Plan, and waits for you to say go in the chat.",
  },
  start: {
    label: "Start right away",
    description: "The agent works at once, without waiting for your go.",
  },
  draft: {
    label: "Only type the prompt",
    description: "The chat opens with the prompt typed in, for you to read, change and send.",
  },
};

/** The mode picked last time, kept in this browser. */
const MODE_KEY = "workhub.agentMode";

function loadMode(): AgentMode {
  const saved = localStorage.getItem(MODE_KEY);
  return AGENT_MODES.find((mode) => mode === saved) ?? "plan";
}

/**
 * "Send to agent": opens a pop-up to say what the agent should do, then starts a claude chat on
 * the task in the terminal. In a list row (small) it shows with the timer's button, when the
 * pointer is over the row; in the task panel (`large`) it's a full button. It's there while the
 * terminal runs claude, and only for tasks that aren't closed.
 */
export function SendToAgentButton({ task, large = false }: { task: Task; large?: boolean }) {
  const status = useTerminalStatus();
  const [opened, setOpened] = useState(false);
  const terminal = status.data;
  if (!terminal?.enabled || !terminal.available || !terminal.chats) return null;
  if (isClosedCategory(task.statusCategory)) return null;

  return (
    <>
      {large ? (
        <Button
          variant="light"
          size="xs"
          leftSection={<IconRobot size={14} />}
          onClick={() => setOpened(true)}
        >
          Send to agent
        </Button>
      ) : (
        <Tooltip label="Send to an agent" openDelay={400}>
          <ActionIcon
            variant="subtle"
            color="gray"
            size="sm"
            className={classes.timerStart}
            onClick={() => setOpened(true)}
            aria-label={`Send #${task.id} to an agent`}
          >
            <IconRobot size={14} />
          </ActionIcon>
        </Tooltip>
      )}
      {opened && (
        <SendToAgentModal taskId={task.id} status={terminal} onClose={() => setOpened(false)} />
      )}
    </>
  );
}

function SendToAgentModal({
  taskId,
  status,
  onClose,
}: {
  taskId: number;
  status: TerminalStatus;
  onClose: () => void;
}) {
  const task = useTask(taskId);
  return (
    <Modal opened onClose={onClose} title={`Send task #${taskId} to an agent`} size={560}>
      {task.data ? (
        <SendForm task={task.data} status={status} onClose={onClose} />
      ) : (
        <Group justify="center" p="lg">
          <Loader size="sm" />
        </Group>
      )}
    </Modal>
  );
}

const sameLabel = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

function SendForm({
  task,
  status,
  onClose,
}: {
  task: TaskDetail;
  status: TerminalStatus;
  onClose: () => void;
}) {
  const updateTask = useUpdateTask();
  const createNote = useCreateNote();
  const addEntry = useAddNoteEntry();
  const project = useProject(task.projectId ?? 0, { enabled: task.projectId !== null });
  const client = useClient(task.clientId ?? 0, { enabled: task.clientId !== null });
  const { openTaskId, closeTask } = useOpenTask();

  // What the agent is asked is the note called "Starting prompt": its newest entry (notes list
  // their entries newest first). Sending with other words adds an entry, so earlier prompts stay.
  const note = task.notes.find((n) => sameLabel(n.label, STARTING_PROMPT_LABEL));
  const earlier = note?.entries[0]?.body ?? "";
  const description = task.notes.find((n) => sameLabel(n.label, "Description"))?.entries[0]?.body;

  const [text, setText] = useState(earlier);
  const [mode, setMode] = useState<AgentMode>(loadMode);
  const [newChat, setNewChat] = useState(false);
  const [folder, setFolder] = useState("");
  const [sending, setSending] = useState(false);

  const chat = task.agentChat;
  const resumes = chat !== null && !newChat;
  const defaultFolder = project.data?.workFolder || client.data?.workFolder || status.folder;
  // A note that's there can't be emptied here: the agent would still read it.
  const canSend = !note || text.trim() !== "";

  async function send() {
    if (!canSend || sending) return;
    setSending(true);
    try {
      if (!task.agentAllowed) await updateTask.mutateAsync({ id: task.id, agentAllowed: true });
      const body = text.trim();
      if (body && body !== earlier.trim()) {
        if (note) await addEntry.mutateAsync({ noteId: note.id, body });
        else await createNote.mutateAsync({ taskId: task.id, label: STARTING_PROMPT_LABEL, body });
      }
      localStorage.setItem(MODE_KEY, mode);
      const chosenFolder = folder.trim();
      requestTerminal({
        taskId: task.id,
        mode,
        ...(newChat ? { newChat } : {}),
        ...(!resumes && chosenFolder ? { folder: chosenFolder } : {}),
      });
      onClose();
      // On a window too narrow for the panel to sit beside the page, it covers the terminal.
      if (openTaskId !== null && window.innerWidth < DOCK_FROM) closeTask({ replace: true });
    } catch {
      // The reason is shown as a notification; the pop-up stays open with what was typed.
    } finally {
      setSending(false);
    }
  }

  function keys(event: KeyboardEvent) {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void send();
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
        <Text size="sm" fw={500} lineClamp={2}>
          {task.title}
        </Text>

        {!task.agentAllowed && (
          <Alert color="blue" variant="light" py="xs">
            This task isn't marked <b>An agent can do this</b> yet. Sending it marks it.
          </Alert>
        )}

        <Textarea
          label="Starting prompt"
          description={`What the agent should do. It's saved as the note called "${STARTING_PROMPT_LABEL}" on the task, which the agent reads. Ctrl+Enter or ⌘+Enter sends.`}
          placeholder={
            description
              ? `Empty: the agent works from the description, "${description.slice(0, 80)}${description.length > 80 ? "…" : ""}"`
              : "Empty: the agent works from the task's description and notes."
          }
          autosize
          minRows={5}
          maxRows={14}
          value={text}
          onChange={(event) => setText(event.currentTarget.value)}
          onKeyDown={keys}
          error={
            !canSend ? "Write what the agent should do. The note is there already." : undefined
          }
          data-autofocus
        />

        <Radio.Group label="What it does" value={mode} onChange={(v) => setMode(v as AgentMode)}>
          <Stack gap="xs" mt={6}>
            {AGENT_MODES.map((value) => (
              <Radio
                key={value}
                value={value}
                label={MODE_TEXT[value].label}
                description={MODE_TEXT[value].description}
              />
            ))}
          </Stack>
        </Radio.Group>

        {chat && (
          <Checkbox
            label="Start a new chat instead"
            description={`Otherwise it continues the agent's chat on this task, started ${formatDateTime(chat.startedAt)}.`}
            checked={newChat}
            onChange={(event) => setNewChat(event.currentTarget.checked)}
          />
        )}

        {resumes ? (
          <Text size="sm" c="dimmed">
            Continues in{" "}
            <Text span ff="monospace">
              {chat.folder}
            </Text>
          </Text>
        ) : (
          <TextInput
            label="Folder"
            description="Where the agent starts. Leave it empty to use the project's or client's work folder (set in their passport), or the terminal's usual folder."
            placeholder={defaultFolder}
            value={folder}
            onChange={(event) => setFolder(event.currentTarget.value)}
            spellCheck={false}
            autoComplete="off"
          />
        )}

        <Group justify="flex-end" gap="xs">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            loading={sending}
            disabled={!canSend}
            leftSection={<IconRobot size={16} />}
          >
            {task.agentAllowed ? "Send to agent" : "Mark it and send"}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
