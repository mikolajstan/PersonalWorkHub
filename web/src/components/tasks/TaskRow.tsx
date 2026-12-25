import {
  ActionIcon,
  Badge,
  Box,
  Center,
  Checkbox,
  ColorSwatch,
  Group,
  Loader,
  Stack,
  Text,
  Tooltip,
  UnstyledButton,
} from "@mantine/core";
import {
  IconAlarm,
  IconAlertTriangle,
  IconCalendar,
  IconChevronRight,
  IconCircle,
  IconClockHour4,
  IconCircleCheckFilled,
  IconCircleXFilled,
  IconFlag3Filled,
  IconListCheck,
  IconRobot,
  IconSubtask,
  IconSun,
} from "@tabler/icons-react";
import {
  formatDuration,
  isClosedCategory,
  TASK_PRIORITY_LABELS,
  type Color,
  type Task,
} from "@workhub/shared";
import { useQueryClient } from "@tanstack/react-query";
import dayjs from "dayjs";
import {
  useEffect,
  useState,
  type HTMLAttributes,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from "react";
import { Link } from "react-router";
import { tasksQuery, useOrderTasks, useTasks } from "../../api/tasks";
import { useStatuses } from "../../api/taskStatuses";
import { colorCss } from "../../lib/colors";
import {
  alertLabel,
  dueLabel,
  formatDate,
  formatDateTime,
  myDaySinceLabel,
  PRIORITY_COLORS,
  subtaskCount,
  taskLabel,
} from "../../lib/format";
import { SortableRows } from "./SortableRows";
import { MyDayButton } from "./MyDayButton";
import { SendToAgentButton } from "./SendToAgent";
import { StatusMenu } from "./StatusMenu";
import { TimerButton } from "./TimerButton";
import classes from "./TaskList.module.css";
import { useOpenTask } from "./useOpenTask";
import { useTaskSelection } from "./selection";
import { useTaskStatus } from "./useTaskStatus";

/** How far a subtask under its parent is indented. */
const NESTED_INDENT = 44;

/** What makes a row draggable (SortableRows): its listeners and attributes, and its element. */
export interface RowDrag {
  props: HTMLAttributes<HTMLElement>;
  ref: (element: HTMLElement | null) => void;
}

interface TaskRowProps {
  task: Task;
  /** Leave out the client's name, e.g. on that client's own page. */
  hideClient?: boolean;
  /** Leave out the project's name, e.g. on that project's own page. */
  hideProject?: boolean;
  /** Leave out "Subtask of …", e.g. in the parent's own panel. */
  hideParent?: boolean;
  /** The task whose panel lists this row: closing this task's panel goes back to it. */
  openedFrom?: number;
  /** Shown under its parent: indented, without the client, project or parent. */
  nested?: boolean;
  /** The colour of the client's group, for the dot before the client's name. */
  groupColor?: Color;
  /**
   * On the My day page: today's date, so a task left over from an earlier day says since when.
   */
  myDayToday?: string;
  /**
   * Makes the row draggable, where the list can be reordered (SortableRows): the row itself, not
   * its subtasks shown under it.
   */
  drag?: RowDrag;
}

/**
 * One task in a list, on two lines: the title, then where it belongs and when it's due. Clicking
 * it anywhere but on a control opens the task panel. A task with subtasks has an arrow that shows
 * them under it. In a list whose tasks can be selected (SelectableTasks) it starts with a checkbox.
 */
export function TaskRow({
  task,
  hideClient = false,
  hideProject = false,
  hideParent = false,
  openedFrom,
  nested = false,
  groupColor,
  myDayToday,
  drag,
}: TaskRowProps) {
  const { setStatus, dialog } = useTaskStatus(task);
  const { openTask, closeTask, openTaskId } = useOpenTask();
  const [expanded, setExpanded] = useState(false);
  const statuses = useStatuses();
  const closed = isClosedCategory(task.statusCategory);
  // Whole days since the last status change, shown on the Stuck badge.
  const stuckDays = dayjs().diff(task.statusChangedAt, "day");
  const due = task.dueDate && !closed ? dueLabel(task.dueDate) : null;
  const alertAhead = task.remindAt && !closed && dayjs(task.remindAt).isAfter(dayjs());
  const hasSubtasks = !nested && task.subtaskProgress.total > 0;
  // A parent that sorts higher because of one of its subtasks says so.
  const urgentSubtask = task.effectivePriority !== task.priority;
  // The same for the due date: the earliest of its open subtasks', when that's sooner.
  const subtaskDue =
    task.effectiveDueDate !== null && task.effectiveDueDate !== task.dueDate && !closed
      ? dueLabel(task.effectiveDueDate)
      : null;
  const selection = useTaskSelection();
  const refreshSelected = selection?.refresh;
  useEffect(() => refreshSelected?.(task), [refreshSelected, task]);

  const where = [
    hideClient || nested ? null : task.clientName,
    hideProject || nested ? null : task.projectName,
  ].filter(Boolean);

  const meta = [
    where.length > 0 && (
      <Group key="where" gap={6} wrap="nowrap" miw={0}>
        {groupColor && !hideClient && !nested && (
          <ColorSwatch color={colorCss(groupColor)} size={8} withShadow={false} />
        )}
        <Text size="xs" c="dimmed" truncate>
          {where.join(" · ")}
        </Text>
      </Group>
    ),
    task.parentTitle && !hideParent && !nested && (
      <Group key="parent" gap={4} c="dimmed" wrap="nowrap" miw={0}>
        <IconSubtask size={12} style={{ flexShrink: 0 }} />
        <Text size="xs" truncate>
          Subtask of {taskLabel(task.parentId!, task.parentTitle)}
        </Text>
      </Group>
    ),
    due &&
      (due.color === "gray" ? (
        <Group key="due" gap={4} c="dimmed" wrap="nowrap">
          <IconCalendar size={12} />
          <Text size="xs">{due.label}</Text>
        </Group>
      ) : (
        <Badge
          key="due"
          size="xs"
          variant="light"
          color={due.color}
          leftSection={<IconCalendar size={10} />}
        >
          {due.label}
        </Badge>
      )),
    subtaskDue && (
      <Tooltip key="subtask-due" label="The earliest due date of its open subtasks. Sorted by it.">
        <Badge
          size="xs"
          variant="light"
          color={subtaskDue.color}
          leftSection={<IconCalendar size={10} />}
        >
          Subtask: {subtaskDue.label}
        </Badge>
      </Tooltip>
    ),
    alertAhead && (
      <Tooltip key="alert" label={`Alert at ${formatDateTime(task.remindAt!)}`}>
        <Group gap={4} c="dimmed" wrap="nowrap">
          <IconAlarm size={12} />
          <Text size="xs">{alertLabel(task.remindAt!)}</Text>
        </Group>
      </Tooltip>
    ),
    myDayToday && task.myDaySince !== null && task.myDaySince < myDayToday && !closed && (
      <Tooltip key="myday" label="Left over from an earlier day">
        <Badge size="xs" variant="light" color="yellow" leftSection={<IconSun size={10} />}>
          {myDaySinceLabel(task.myDaySince, myDayToday)}
        </Badge>
      </Tooltip>
    ),
    task.checklistProgress.total > 0 && (
      <Group key="checklist" gap={2} c="dimmed" wrap="nowrap">
        <IconListCheck size={12} />
        <Text size="xs">
          {task.checklistProgress.done}/{task.checklistProgress.total}
        </Text>
      </Group>
    ),
    hasSubtasks && (
      <Group key="subtasks" gap={2} c="dimmed" wrap="nowrap">
        <IconSubtask size={12} />
        <Text size="xs">{subtaskCount(task.subtaskProgress)} subtasks</Text>
      </Group>
    ),
    task.trackedSeconds > 0 && (
      <Tooltip key="time" label="Time tracked">
        <Group gap={2} c="dimmed" wrap="nowrap">
          <IconClockHour4 size={12} />
          <Text size="xs">{formatDuration(task.trackedSeconds)}</Text>
        </Group>
      </Tooltip>
    ),
    task.agentAllowed && (
      <Tooltip key="agent" label="An agent can do this">
        <Group gap={2} c="dimmed" wrap="nowrap">
          <IconRobot size={12} />
          <Text size="xs">Agent</Text>
        </Group>
      </Tooltip>
    ),
    ...task.tags.map((tag) => (
      // A link to the list of this tag. It must not open the row's task or start a drag, so the
      // clicks and presses stop here.
      <Badge
        key={`tag-${tag.id}`}
        component={Link}
        to={`/tasks?tagId=${tag.id}`}
        size="xs"
        variant="dot"
        color={tag.color}
        className={classes.tagLink}
        onClick={(event: MouseEvent) => event.stopPropagation()}
        onPointerDown={(event: PointerEvent) => event.stopPropagation()}
        onKeyDown={(event: KeyboardEvent) => event.stopPropagation()}
      >
        {tag.name}
      </Badge>
    )),
  ].filter(Boolean);

  // A second click on the open task closes its panel.
  function toggleTask() {
    if (openTaskId === task.id) closeTask();
    else openTask(task.id, { backTo: openedFrom });
  }

  // The whole row opens the task, not only its text. Buttons, links and the checkbox keep their own
  // click, and so does a menu or popover opened from the row: it's the row's child in React, but not
  // on the page.
  function clickRow(event: MouseEvent<HTMLDivElement>) {
    const target = event.target as Element;
    if (!event.currentTarget.contains(target) || target.closest("a, button, input, label")) return;
    toggleTask();
  }

  return (
    <div>
      <Box
        // Focusable by the arrow keys; a row that can be dragged takes Tab as well.
        tabIndex={-1}
        data-task-row={task.id}
        {...drag?.props}
        ref={drag?.ref}
        onClick={clickRow}
        className={classes.row}
        data-active={openTaskId === task.id || undefined}
        data-nested={nested || undefined}
        data-draggable={drag ? true : undefined}
        aria-label={drag ? `#${task.id} ${task.title}` : undefined}
        py={nested ? 6 : 10}
        pr="sm"
        pl={nested ? NESTED_INDENT : 6}
      >
        <Group wrap="nowrap" gap={6} align="flex-start">
          {!nested && (
            <Box w={24} pt={4} style={{ flexShrink: 0 }}>
              {hasSubtasks && (
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  size="sm"
                  onClick={() => setExpanded((open) => !open)}
                  aria-expanded={expanded}
                  aria-label={`${expanded ? "Hide" : "Show"} subtasks of ${task.title}`}
                >
                  <IconChevronRight
                    size={14}
                    className={classes.chevron}
                    data-open={expanded || undefined}
                  />
                </ActionIcon>
              )}
            </Box>
          )}

          {selection && (
            <Checkbox
              size="xs"
              // In line with the title's first line.
              pt={nested ? 3 : 5}
              pr={6}
              checked={selection.has(task.id)}
              onChange={(event) => selection.toggle(task, event.currentTarget.checked)}
              aria-label={`Select #${task.id}`}
            />
          )}

          <UnstyledButton
            data-task-title
            onClick={toggleTask}
            style={{ flex: 1, minWidth: 0 }}
            pt={nested ? 0 : 2}
          >
            {/* A <div>, not Text's usual <p>, because a <p> can't hold the badges' <div>s. */}
            <Text
              component="div"
              size="sm"
              fw={nested ? 500 : 600}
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
              <Text span inherit c="dimmed" fw={400}>
                #{task.id} –
              </Text>{" "}
              {task.title}
              {urgentSubtask && !closed && (
                <Tooltip label="Sorted by its most urgent open subtask">
                  <Badge
                    size="xs"
                    variant="light"
                    color={PRIORITY_COLORS[task.effectivePriority]}
                    ml={6}
                    style={{ verticalAlign: 1 }}
                  >
                    Subtask: {TASK_PRIORITY_LABELS[task.effectivePriority]}
                  </Badge>
                </Tooltip>
              )}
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

            {meta.length > 0 && (
              <Group gap="4px 12px" mt={4} wrap="wrap">
                {meta}
              </Group>
            )}
          </UnstyledButton>

          {/* The status and the circle that marks it done, and the quick buttons under them. All
              at the right edge, so a longer status or a running timer doesn't move the others from
              row to row. */}
          <Stack gap={0} align="flex-end" style={{ flexShrink: 0 }}>
            <Group gap={6} wrap="nowrap">
              <StatusMenu status={task.status} onChange={setStatus} />
              <Tooltip label={closed ? "Reopen" : "Mark as done"} openDelay={400}>
                <ActionIcon
                  variant="subtle"
                  color={task.statusCategory === "done" ? "green" : "gray"}
                  radius="xl"
                  size={nested ? "sm" : "md"}
                  // As wide under a parent, where it's smaller, so the statuses line up.
                  w={28}
                  onClick={() => setStatus(statuses.defaultKey(closed ? "todo" : "done"))}
                  aria-label={closed ? "Reopen task" : "Mark task as done"}
                >
                  {task.statusCategory === "done" ? (
                    <IconCircleCheckFilled size={nested ? 16 : 20} />
                  ) : task.statusCategory === "cancelled" ? (
                    <IconCircleXFilled size={nested ? 16 : 20} />
                  ) : (
                    <IconCircle size={nested ? 16 : 20} />
                  )}
                </ActionIcon>
              </Tooltip>
            </Group>
            <Group gap={6} wrap="nowrap" justify="flex-end">
              <TimerButton task={task} />
              <MyDayButton task={task} />
              <SendToAgentButton task={task} />
            </Group>
          </Stack>
        </Group>
      </Box>

      {expanded && <Subtasks parentId={task.id} />}
      {dialog}
    </div>
  );
}

/**
 * A task's subtasks, in the order the task panel shows them, done ones included. Dragged, they're
 * shown in the new order at once, and it's saved (the list reloads after either way).
 */
function Subtasks({ parentId }: { parentId: number }) {
  const query = { parentId, view: "all", sort: "position" } as const;
  const subtasks = useTasks(query);
  const queryClient = useQueryClient();
  const orderTasks = useOrderTasks();

  function move(tasks: Task[], ids: number[]) {
    const { queryKey } = tasksQuery(query);
    queryClient.setQueryData(queryKey, (list) => list && { ...list, items: tasks });
    orderTasks.mutate(ids, { onError: () => void queryClient.invalidateQueries({ queryKey }) });
  }

  return (
    <div className={classes.subtasks}>
      {subtasks.data ? (
        <SortableRows
          tasks={subtasks.data.items}
          rowProps={() => ({ nested: true })}
          onMove={move}
          subtasks
        />
      ) : (
        <Center py="xs">
          <Loader size="xs" />
        </Center>
      )}
    </div>
  );
}
