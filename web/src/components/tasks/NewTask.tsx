import { ActionIcon, Affix, Button, Group, Select, Stack, Text, TextInput } from "@mantine/core";
import { IconPlus } from "@tabler/icons-react";
import { TASK_STATUSES, TASK_STATUS_LABELS, type TaskStatus } from "@workhub/shared";
import { useState, type FormEvent } from "react";
import { useClients, useProjects } from "../../api/clients";
import { useCreateTask } from "../../api/tasks";
import { getNewTaskDefaults, useOpenTask, type NewTaskDefaults } from "./useOpenTask";

/**
 * "New task": a button that opens the task panel for a new task. On a phone it's a round +
 * floating at the bottom right instead, where a thumb reaches it.
 */
export function NewTaskButton({
  defaults,
  size = "sm",
}: {
  /** What the new task starts with, e.g. the client whose page you're on. */
  defaults?: NewTaskDefaults;
  size?: "xs" | "sm";
}) {
  const { openNewTask, openTaskId, isNewTask } = useOpenTask();
  const open = () => openNewTask(defaults);

  return (
    <>
      <Button size={size} leftSection={<IconPlus size={16} />} onClick={open} visibleFrom="sm">
        New task
      </Button>
      {/* Hidden while the panel is open: it would sit on top of the panel's own buttons. */}
      {openTaskId === null && !isNewTask && (
        <Affix position={{ bottom: 20, right: 20 }} hiddenFrom="sm">
          <ActionIcon
            size={56}
            radius="xl"
            onClick={open}
            aria-label="New task"
            style={{ boxShadow: "var(--mantine-shadow-md)" }}
          >
            <IconPlus size={26} />
          </ActionIcon>
        </Affix>
      )}
    </>
  );
}

/**
 * The New task panel: a title and a status, and nothing is saved until "Add task". The panel
 * then turns into the task's own panel, so the other fields can be filled in straight away.
 */
export function NewTaskForm() {
  const [defaults] = useState(getNewTaskDefaults);
  const [title, setTitle] = useState("");
  const [status, setStatus] = useState<TaskStatus>("todo");
  const createTask = useCreateTask();
  const { openTask } = useOpenTask();
  const clients = useClients();
  const projects = useProjects();

  const client = clients.data?.find((c) => c.id === defaults.clientId);
  const project = projects.data?.find((p) => p.id === defaults.projectId);
  const projectClient = clients.data?.find((c) => c.id === project?.clientId);
  const forWhom = project ? `${projectClient?.name ?? "?"} · ${project.name}` : client?.name;

  function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed || createTask.isPending) return;
    createTask
      .mutateAsync({ ...defaults, title: trimmed, status })
      // Replace the address, so Back closes the panel instead of going back to an empty form.
      .then((task) => openTask(task.id, { replace: true }))
      // The reason is already shown as a notification; the form keeps what was typed.
      .catch(() => {});
  }

  return (
    <form onSubmit={submit}>
      <Stack>
        <TextInput
          label="Title"
          placeholder="What needs doing?"
          required
          data-autofocus
          value={title}
          onChange={(event) => setTitle(event.currentTarget.value)}
        />
        <Select
          label="Status"
          data={TASK_STATUSES.map((value) => ({ value, label: TASK_STATUS_LABELS[value] }))}
          value={status}
          onChange={(value) => value && setStatus(value as TaskStatus)}
          allowDeselect={false}
        />
        {forWhom && (
          <Text size="sm" c="dimmed">
            For {forWhom}
          </Text>
        )}
        <Text size="sm" c="dimmed">
          Nothing is saved until you add the task. The other fields come right after.
        </Text>
        <Group>
          <Button type="submit" disabled={!title.trim()} loading={createTask.isPending}>
            Add task
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
