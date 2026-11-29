import { ActionIcon, Badge, Group, Paper, Text, Tooltip, UnstyledButton } from "@mantine/core";
import {
  IconAlertTriangle,
  IconCircle,
  IconCircleCheckFilled,
  IconCircleXFilled,
  IconFlag3Filled,
  IconListCheck,
  IconSubtask,
} from "@tabler/icons-react";
import { CLOSED_TASK_STATUSES, TASK_PRIORITY_LABELS, type Task } from "@workhub/shared";
import dayjs from "dayjs";
import { useUpdateTask } from "../../api/tasks";
import { dueLabel, formatDate, PRIORITY_COLORS } from "../../lib/format";
import { StatusMenu } from "./StatusMenu";
import { useOpenTask } from "./useOpenTask";

interface TaskRowProps {
  task: Task;
  /** Leave out the client's name, e.g. on that client's own page. */
  hideClient?: boolean;
  /** Leave out the project's name, e.g. on that project's own page. */
  hideProject?: boolean;
}

/** One task in a list. Clicking it opens the task panel. */
export function TaskRow({ task, hideClient = false, hideProject = false }: TaskRowProps) {
  const updateTask = useUpdateTask();
  const { openTask } = useOpenTask();
  const closed = CLOSED_TASK_STATUSES.includes(task.status);
  // Whole days since the last status change, shown on the Stuck badge.
  const stuckDays = dayjs().diff(task.statusChangedAt, "day");
  const due = task.dueDate ? dueLabel(task.dueDate) : null;

  const meta = [hideClient ? null : task.clientName, hideProject ? null : task.projectName].filter(
    Boolean,
  );

  return (
    <Paper withBorder radius="md" px="sm" py={8}>
      <Group wrap="nowrap" gap="sm" align="center">
        <Tooltip label={closed ? "Reopen" : "Mark as done"} openDelay={400}>
          <ActionIcon
            variant="subtle"
            color={task.status === "done" ? "green" : "gray"}
            radius="xl"
            onClick={() => updateTask.mutate({ id: task.id, status: closed ? "todo" : "done" })}
            aria-label={closed ? "Reopen task" : "Mark task as done"}
          >
            {task.status === "done" ? (
              <IconCircleCheckFilled size={20} />
            ) : task.status === "cancelled" ? (
              <IconCircleXFilled size={20} />
            ) : (
              <IconCircle size={20} />
            )}
          </ActionIcon>
        </Tooltip>

        {/* The title and the badges wrap onto two lines when the row is narrow (on a phone). */}
        <Group gap="xs" wrap="wrap" style={{ flex: 1, minWidth: 0 }}>
          <UnstyledButton
            onClick={() => openTask(task.id)}
            style={{ flex: "1 1 14rem", minWidth: 0 }}
          >
            {/* A <div>, not Text's usual <p>, because a <p> can't hold the Stuck badge's <div>. */}
            <Text
              component="div"
              size="sm"
              fw={500}
              lineClamp={2}
              td={closed ? "line-through" : undefined}
              c={closed ? "dimmed" : undefined}
            >
              {task.priority !== "none" && (
                <Tooltip label={`${TASK_PRIORITY_LABELS[task.priority]} priority`}>
                  <IconFlag3Filled
                    size={14}
                    color={`var(--mantine-color-${PRIORITY_COLORS[task.priority]}-filled)`}
                    style={{ verticalAlign: -2, marginRight: 6 }}
                  />
                </Tooltip>
              )}
              {task.title}
              {task.isStuck && (
                <Tooltip label={`No status change since ${formatDate(task.statusChangedAt)}`}>
                  <Badge
                    size="xs"
                    color="red"
                    variant="light"
                    leftSection={<IconAlertTriangle size={10} />}
                    ml={6}
                    style={{ verticalAlign: 1 }}
                  >
                    Stuck {stuckDays} days
                  </Badge>
                </Tooltip>
              )}
            </Text>

            <Group gap={8} mt={2} wrap="wrap">
              {meta.length > 0 && (
                <Text size="xs" c="dimmed">
                  {meta.join(" · ")}
                </Text>
              )}
              {task.checklistProgress.total > 0 && (
                <Group gap={2} c="dimmed">
                  <IconListCheck size={12} />
                  <Text size="xs">
                    {task.checklistProgress.done}/{task.checklistProgress.total}
                  </Text>
                </Group>
              )}
              {task.subtaskProgress.total > 0 && (
                <Group gap={2} c="dimmed">
                  <IconSubtask size={12} />
                  <Text size="xs">
                    {task.subtaskProgress.done}/{task.subtaskProgress.total}
                  </Text>
                </Group>
              )}
              {task.tags.map((tag) => (
                <Badge key={tag.id} size="xs" variant="dot" color={tag.color}>
                  {tag.name}
                </Badge>
              ))}
            </Group>
          </UnstyledButton>

          <Group gap="xs" wrap="nowrap" style={{ flexShrink: 0 }}>
            {due && !closed && (
              <Badge size="sm" variant="light" color={due.color}>
                {due.label}
              </Badge>
            )}
            <StatusMenu
              status={task.status}
              onChange={(status) => updateTask.mutate({ id: task.id, status })}
            />
          </Group>
        </Group>
      </Group>
    </Paper>
  );
}
