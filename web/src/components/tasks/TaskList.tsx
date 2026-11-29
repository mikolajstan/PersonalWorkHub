import { Alert, Skeleton, Stack, Text } from "@mantine/core";
import type { TaskListQuery } from "@workhub/shared";
import { useTasks } from "../../api/tasks";
import { TaskRow } from "./TaskRow";

interface TaskListProps {
  query: TaskListQuery;
  hideClient?: boolean;
  hideProject?: boolean;
  emptyText?: string;
}

/** Loads tasks matching `query` from the API and shows them as rows. */
export function TaskList({
  query,
  hideClient,
  hideProject,
  emptyText = "No tasks here.",
}: TaskListProps) {
  const tasks = useTasks(query);

  if (tasks.isPending) {
    return (
      <Stack gap="xs">
        {[1, 2, 3].map((n) => (
          <Skeleton key={n} h={52} radius="md" />
        ))}
      </Stack>
    );
  }
  if (tasks.isError) {
    return (
      <Alert color="red" title="Couldn't load tasks">
        {tasks.error.message}
      </Alert>
    );
  }
  if (tasks.data.items.length === 0) {
    return (
      <Text c="dimmed" size="sm" py="md">
        {emptyText}
      </Text>
    );
  }

  return (
    <Stack gap={6} style={{ opacity: tasks.isPlaceholderData ? 0.6 : 1 }}>
      {tasks.data.items.map((task) => (
        <TaskRow key={task.id} task={task} hideClient={hideClient} hideProject={hideProject} />
      ))}
      {tasks.data.total > tasks.data.items.length && (
        <Text size="xs" c="dimmed">
          Showing {tasks.data.items.length} of {tasks.data.total}.
        </Text>
      )}
    </Stack>
  );
}
