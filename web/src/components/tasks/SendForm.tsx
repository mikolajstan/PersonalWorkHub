import { Alert, Button, Checkbox, Stack, Text, Textarea } from "@mantine/core";
import { IconRobot } from "@tabler/icons-react";
import { STARTING_PROMPT_LABEL, type TaskDetail, type TerminalStatus } from "@workhub/shared";
import { useState, type KeyboardEvent } from "react";
import { useClient, useProject } from "../../api/clients";
import { useUpdateTask } from "../../api/tasks";
import { DOCK_FROM } from "../../layout/useShellPanels";
import { formatDateTime } from "../../lib/format";
import { requestTerminal } from "../../terminal/terminalRequest";
import { AgentChatFields, agentChatOptions, NEW_AGENT_CHAT } from "./AgentChatFields";
import { promptOf, useSavePrompt } from "./promptNote";
import classes from "./SendToAgent.module.css";
import { useOpenTask } from "./useOpenTask";
import { FormActions } from "../Buttons";

/**
 * What one task's agent is asked, and where its chat starts. In the window that SendToAgent.tsx
 * opens.
 */
export function SendForm({
  task,
  status,
  onClose,
}: {
  task: TaskDetail;
  status: TerminalStatus;
  onClose: () => void;
}) {
  const updateTask = useUpdateTask();
  const savePrompt = useSavePrompt();
  const project = useProject(task.projectId ?? 0, { enabled: task.projectId !== null });
  const client = useClient(task.clientId ?? 0, { enabled: task.clientId !== null });
  const { openTaskId, closeTask } = useOpenTask();

  const { label: noteLabel, exists, body: earlier } = promptOf(task);
  // Until something is typed here it follows the note, which can be changed meanwhile.
  const [typed, setText] = useState<string | null>(null);
  const text = typed ?? earlier;
  const [plan, setPlan] = useState(false);
  const [newChat, setNewChat] = useState(false);
  const [newChatFields, setNewChatFields] = useState(NEW_AGENT_CHAT);
  const [sending, setSending] = useState(false);

  const chat = task.agentChat;
  const resumes = chat !== null && !newChat;
  const defaultFolder = project.data?.workFolder || client.data?.workFolder || status.folder;
  // A note that's there can't be emptied here: the agent would still read it.
  const canSend = !exists || text.trim() !== "";
  // With no prompt the agent plans first anyway, so there is nothing to choose.
  const planAnyway = text.trim() === "";

  async function send() {
    if (!canSend || sending) return;
    setSending(true);
    try {
      if (!task.agentAllowed) await updateTask.mutateAsync({ id: task.id, agentAllowed: true });
      await savePrompt(task, text);
      requestTerminal({
        taskId: task.id,
        ...(newChat ? { newChat } : {}),
        ...(plan && !planAnyway ? { plan } : {}),
        ...(resumes ? {} : agentChatOptions(newChatFields)),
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
            exists
              ? `What the agent should do, and where to wait for you. It's the note called "${noteLabel}" on the task: this is its first entry, and changing it here changes that entry. Entries added later correct it, and the agent reads them too. Ctrl+Enter or ⌘+Enter sends.`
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
            , with the model {chat.effort && "and effort "}it ran on before.
          </Text>
        ) : (
          <AgentChatFields
            value={newChatFields}
            onChange={setNewChatFields}
            defaultFolder={defaultFolder}
            folderHint="Where the agent starts. Leave it empty to use the project's or client's work folder (set in their passport), or the terminal's usual folder."
          />
        )}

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
            {task.agentAllowed ? "Send to agent" : "Mark it and send"}
          </Button>
        </FormActions>
      </Stack>
    </form>
  );
}
