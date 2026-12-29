import { Button, Modal, Stack, Text, Textarea, TextInput } from "@mantine/core";
import { IconBrain } from "@tabler/icons-react";
import { useState, type KeyboardEvent } from "react";
import { useCreateSetupTask } from "../../api/tasks";
import { requestTerminal } from "../../terminal/terminalRequest";
import { FormActions } from "../Buttons";

/**
 * "Initialize project": an agent plans a new project with you. It makes a task with what you wrote
 * and starts a claude chat on it, which asks its questions, writes a proposal and, once you approve
 * it, creates the project and its tasks. What it's told is in Settings (Project setup
 * instructions).
 */
export function InitializeProjectModal({
  clientId,
  opened,
  onClose,
}: {
  clientId: number;
  opened: boolean;
  onClose: () => void;
}) {
  const createSetupTask = useCreateSetupTask();
  // Kept when the pop-up is closed, so a click beside it doesn't lose what you wrote.
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [sending, setSending] = useState(false);
  const ready = name.trim() !== "" && description.trim() !== "";

  async function send() {
    if (!ready || sending) return;
    setSending(true);
    try {
      const task = await createSetupTask.mutateAsync({
        clientId,
        name: name.trim(),
        description: description.trim(),
      });
      // Planning is worth the best model and more thinking, whatever claude is set to otherwise.
      requestTerminal({ taskId: task.id, model: "opus", effort: "xhigh" });
      setName("");
      setDescription("");
      onClose();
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
    <Modal opened={opened} onClose={onClose} title="Initialize project" size="lg">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <Stack>
          <Text size="sm" c="dimmed">
            An agent plans the project with you in the terminal. It asks about everything that
            isn&apos;t clear, writes a proposal, and creates the project and its tasks once you
            approve it.
          </Text>
          <TextInput
            label="Name"
            placeholder="Shop speed-up"
            value={name}
            onChange={(event) => setName(event.currentTarget.value)}
            data-autofocus
            required
          />
          <Textarea
            label="Description"
            description="What you want to build, for whom and why, and what you already know: links, materials, limits. Ctrl+Enter or ⌘+Enter sends."
            autosize
            minRows={8}
            maxRows={18}
            value={description}
            onChange={(event) => setDescription(event.currentTarget.value)}
            onKeyDown={keys}
            required
          />
          <FormActions>
            <Button variant="default" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              loading={sending}
              disabled={!ready}
              leftSection={<IconBrain size={16} />}
            >
              Start planning
            </Button>
          </FormActions>
        </Stack>
      </form>
    </Modal>
  );
}
