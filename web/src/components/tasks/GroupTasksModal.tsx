import {
  Alert,
  Button,
  Group,
  Loader,
  Modal,
  SegmentedControl,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import { IconSearch } from "@tabler/icons-react";
import type { Task } from "@workhub/shared";
import { useState, type FormEvent } from "react";
import { useCreateTask, useTasks, useUpdateTasks } from "../../api/tasks";
import { taskLabel } from "../../lib/format";
import { useOpenTask } from "./useOpenTask";
import { FormActions } from "../Buttons";

/** The value all of them share, or null. */
function shared<T>(values: (T | null)[]): T | null {
  return values.every((value) => value === values[0]) ? (values[0] ?? null) : null;
}

/**
 * Makes the given tasks (those selected in a list, or the one in the panel) subtasks of one task: a new one, named here, or one that's there. Then
 * that task's panel opens. Subtasks are one level deep, so a task with subtasks of its own can't go.
 */
export function GroupTasksModal({
  tasks,
  onClose,
  onDone,
}: {
  tasks: Task[];
  onClose: () => void;
  /** Called once they're under the task, e.g. to clear a selection. */
  onDone?: () => void;
}) {
  const [mode, setMode] = useState<"new" | "existing">("new");
  const [title, setTitle] = useState("");
  const [search, setSearch] = useState("");
  const [query] = useDebouncedValue(search.trim(), 250);
  const createTask = useCreateTask();
  const updateTasks = useUpdateTasks();
  const { openTask } = useOpenTask();
  const found = useTasks({ view: "open", q: query || undefined, limit: 100 });

  const parents = tasks.filter((task) => task.subtaskProgress.total > 0);
  const selected = new Set(tasks.map((task) => task.id));
  const candidates = (found.data?.items ?? []).filter(
    // Not the task they're all under already.
    (task) =>
      task.parentId === null &&
      !selected.has(task.id) &&
      task.id !== shared(tasks.map((child) => child.parentId)),
  );
  const pending = createTask.isPending || updateTasks.isPending;

  async function putUnder(parentId: number) {
    await updateTasks.mutateAsync(tasks.map((task) => ({ id: task.id, parentId })));
    onClose();
    onDone?.();
    openTask(parentId);
  }

  function create(event: FormEvent) {
    event.preventDefault();
    if (!title.trim() || pending) return;
    const clientId = shared(tasks.map((task) => task.clientId));
    createTask
      .mutateAsync({
        title: title.trim(),
        clientId,
        projectId: clientId === null ? null : shared(tasks.map((task) => task.projectId)),
        agentAllowed: tasks.every((task) => task.agentAllowed),
      })
      .then((parent) => putUnder(parent.id))
      .catch(() => {}); // already shown as a notification
  }

  const single = tasks.length === 1 ? tasks[0] : undefined;
  const what = single ? `#${single.id}` : `${tasks.length} tasks`;
  return (
    <Modal
      opened
      onClose={onClose}
      title={single?.parentId ? `Change the parent task of ${what}` : `Put ${what} under a task`}
      size={520}
    >
      {parents.length > 0 ? (
        <Alert color="orange" variant="light">
          {parents.map((task) => taskLabel(task.id, task.title)).join(", ")}{" "}
          {parents.length === 1 ? "has subtasks of its own" : "have subtasks of their own"}, and
          subtasks are only one level deep. Leave {parents.length === 1 ? "it" : "them"} out of the
          selection, or pick {parents.length === 1 ? "it" : "one"} as the parent.
        </Alert>
      ) : (
        <Stack gap="md">
          <SegmentedControl
            data={[
              { value: "new", label: "New task" },
              { value: "existing", label: "Existing task" },
            ]}
            value={mode}
            onChange={(value) => setMode(value as typeof mode)}
          />
          {mode === "new" ? (
            <form onSubmit={create}>
              <Stack gap="md">
                <TextInput
                  label="Parent task's title"
                  description={
                    single
                      ? "It takes this task's client and project. This task keeps everything of its own."
                      : "It takes the client and project the tasks share. The tasks keep everything of their own."
                  }
                  placeholder="Visual fixes"
                  value={title}
                  maxLength={500}
                  onChange={(event) => setTitle(event.currentTarget.value)}
                  data-autofocus
                />
                <FormActions>
                  <Button variant="default" onClick={onClose}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={!title.trim()} loading={pending}>
                    Create and group
                  </Button>
                </FormActions>
              </Stack>
            </form>
          ) : (
            <>
              <TextInput
                placeholder="Search open tasks"
                aria-label="Search open tasks"
                leftSection={<IconSearch size={16} />}
                value={search}
                onChange={(event) => setSearch(event.currentTarget.value)}
                autoFocus
              />
              {found.isPending ? (
                <Loader size="sm" mx="auto" />
              ) : candidates.length === 0 ? (
                <Text c="dimmed" size="sm">
                  No open task matches that.
                </Text>
              ) : (
                <Stack gap={4} mah={360} style={{ overflowY: "auto" }}>
                  {candidates.slice(0, 30).map((task) => (
                    <Group key={task.id} justify="space-between" wrap="nowrap" gap="sm">
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <Text size="sm" fw={500} lineClamp={1}>
                          {taskLabel(task.id, task.title)}
                        </Text>
                        {task.clientName && (
                          <Text size="xs" c="dimmed" truncate>
                            {[task.clientName, task.projectName].filter(Boolean).join(" · ")}
                          </Text>
                        )}
                      </div>
                      <Button
                        size="compact-sm"
                        variant="light"
                        // A long title is cut short, never the button.
                        style={{ flexShrink: 0 }}
                        disabled={pending}
                        onClick={() => void putUnder(task.id)}
                        aria-label={`Put under #${task.id}`}
                      >
                        Put here
                      </Button>
                    </Group>
                  ))}
                </Stack>
              )}
            </>
          )}
        </Stack>
      )}
    </Modal>
  );
}
