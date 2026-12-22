import {
  ActionIcon,
  Alert,
  Button,
  Checkbox,
  Group,
  Loader,
  Modal,
  Stack,
  Text,
  Textarea,
  TagsInput,
  TextInput,
  Tooltip,
} from "@mantine/core";
import { IconRobot } from "@tabler/icons-react";
import {
  isClosedCategory,
  type AgentModel,
  STARTING_PROMPT_LABEL,
  STARTING_PROMPT_LABELS,
  type Task,
  type TaskDetail,
  type TerminalStatus,
} from "@workhub/shared";
import { useState, type KeyboardEvent } from "react";
import { useClient, useProject } from "../../api/clients";
import { useAddNoteEntry, useCreateNote, useTask, useUpdateTask } from "../../api/tasks";
import { useTerminalStatus } from "../../api/terminal";
import { formatDateTime } from "../../lib/format";
import { AgentModelSelect } from "../../terminal/AgentModelSelect";
import { DOCK_FROM } from "../../layout/useShellPanels";
import { requestTerminal } from "../../terminal/terminalRequest";
import classes from "./TaskList.module.css";
import { useOpenTask } from "./useOpenTask";

/**
 * "Send to agent": opens a pop-up to say what the agent should do (and when to wait for you), then
 * starts a claude chat on the task in the terminal. In a list row (small) it shows with the timer's button, when the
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

/** Whether a note's label is one of the prompt's (the case and the spaces around it don't count). */
const isPromptLabel = (label: string) =>
  STARTING_PROMPT_LABELS.some((prompt) => prompt.toLowerCase() === label.trim().toLowerCase());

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

  // What the agent is asked is the note called "Starting prompt" or "Initial prompt": its newest
  // entry (notes list their entries newest first). Sending with other words adds an entry, so
  // earlier prompts stay. Without such a note, the pop-up makes a "Starting prompt" one.
  const note = task.notes.find((n) => isPromptLabel(n.label));
  const noteLabel = note?.label.trim() ?? STARTING_PROMPT_LABEL;
  const earlier = note?.entries[0]?.body ?? "";

  const [text, setText] = useState(earlier);
  const [plan, setPlan] = useState(false);
  const [newChat, setNewChat] = useState(false);
  const [folder, setFolder] = useState("");
  const [addDirs, setAddDirs] = useState<string[]>([]);
  const [model, setModel] = useState<AgentModel | undefined>();
  const [trust, setTrust] = useState(false);
  const [sending, setSending] = useState(false);

  const chat = task.agentChat;
  const resumes = chat !== null && !newChat;
  const defaultFolder = project.data?.workFolder || client.data?.workFolder || status.folder;
  // A note that's there can't be emptied here: the agent would still read it.
  const canSend = !note || text.trim() !== "";
  // With no prompt the agent plans first anyway, so there is nothing to choose.
  const planAnyway = text.trim() === "";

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
      const chosenFolder = folder.trim();
      requestTerminal({
        taskId: task.id,
        ...(newChat ? { newChat } : {}),
        ...(plan && !planAnyway ? { plan } : {}),
        ...(!resumes && chosenFolder ? { folder: chosenFolder } : {}),
        ...(!resumes && addDirs.length ? { addDirs } : {}),
        ...(!resumes && model ? { model } : {}),
        ...(!resumes && trust ? { trust } : {}),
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
          label={noteLabel}
          description={
            note
              ? `What the agent should do, and where to wait for you. It's the note called "${noteLabel}" on the task: changing it here adds a new entry. Ctrl+Enter or ⌘+Enter sends.`
              : `What the agent should do, and where to wait for you, like "build a fix, test it, and wait for my approval before committing". It's saved as the note called "${STARTING_PROMPT_LABEL}" on the task. Ctrl+Enter or ⌘+Enter sends.`
          }
          placeholder="Empty: the agent reads the task, writes a plan as a note, and waits for your approval before changing anything."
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

        <Checkbox
          label="Plan first"
          description={
            planAnyway
              ? `With no prompt the agent always plans first: it writes its plan as a note called "Plan" and waits for your approval.`
              : `The agent writes its plan as a note called "Plan" and waits for your approval before doing what the prompt says.`
          }
          checked={plan || planAnyway}
          disabled={planAnyway}
          onChange={(event) => setPlan(event.currentTarget.checked)}
        />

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
            , with the model it ran on before.
          </Text>
        ) : (
          <>
            <TextInput
              label="Folder"
              description="Where the agent starts. Leave it empty to use the project's or client's work folder (set in their passport), or the terminal's usual folder."
              placeholder={defaultFolder}
              value={folder}
              onChange={(event) => setFolder(event.currentTarget.value)}
              spellCheck={false}
              autoComplete="off"
            />
            <TagsInput
              label="Also give it access to"
              description="Other folders the agent may read and change. Type a path and press Enter."
              placeholder={addDirs.length ? undefined : "~/work/another-project"}
              value={addDirs}
              onChange={setAddDirs}
              spellCheck={false}
              clearable
            />
            <AgentModelSelect value={model} onChange={setModel} />
            <Checkbox
              label="Trust this folder"
              description="claude asks whether you trust a folder the first time it runs there. Ticking this marks the folder (and the extra ones) as trusted in claude's own settings first, so it doesn't ask. Leave it off for a folder you haven't looked at: its settings and hooks would run unasked."
              checked={trust}
              onChange={(event) => setTrust(event.currentTarget.checked)}
            />
          </>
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
