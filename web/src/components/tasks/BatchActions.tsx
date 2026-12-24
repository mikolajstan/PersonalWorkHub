import {
  Button,
  CloseButton,
  ColorSwatch,
  Group,
  Menu,
  Modal,
  Paper,
  Text,
  type ButtonProps,
} from "@mantine/core";
import {
  IconArrowBackUp,
  IconChevronDown,
  IconCircleCheck,
  IconFlag3Filled,
  IconRobot,
  IconSubtask,
  IconSun,
} from "@tabler/icons-react";
import {
  isClosedCategory,
  TASK_PRIORITIES,
  TASK_PRIORITY_LABELS,
  type Task,
  type TaskStatus,
  type TaskUpdate,
} from "@workhub/shared";
import { useState } from "react";
import { useUpdateTasks } from "../../api/tasks";
import { useStatuses } from "../../api/taskStatuses";
import { colorCss } from "../../lib/colors";
import { PRIORITY_COLORS } from "../../lib/format";
import { GroupTasksModal } from "./GroupTasksModal";
import { useCanSend } from "./SendToAgent";
import { setSendTasks } from "./sendWindow";
import classes from "./TaskList.module.css";
import { FormActions } from "../Buttons";

const BUTTON = {
  size: "xs",
  variant: "default",
  className: classes.glow,
} satisfies ButtonProps & { className?: string };
const isOpen = (task: Task) => !isClosedCategory(task.statusCategory);

/**
 * The box shown after a list while tasks are selected in it: one change for all of them. It stays
 * at the bottom of the window while the list scrolls. Tasks that a change doesn't fit are left out of it
 * (a closed task can't go on My day).
 */
export function BatchActions({
  tasks,
  onSelectAll,
  onClear,
}: {
  tasks: Task[];
  /** Selects every task on screen. Left out: they all are. */
  onSelectAll?: () => void;
  onClear: () => void;
}) {
  const updateTasks = useUpdateTasks();
  const statuses = useStatuses();
  const canSend = useCanSend();
  const [grouping, setGrouping] = useState(false);
  // A closing status waiting for an answer: what to do with the open subtasks.
  const [asking, setAsking] = useState<{ status: TaskStatus; tasks: Task[] } | null>(null);

  const change = (which: Task[], changes: TaskUpdate) =>
    updateTasks.mutate(which.map((task) => ({ id: task.id, ...changes })));

  const open = tasks.filter(isOpen);
  const planned = open.length > 0 && open.every((task) => task.myDaySince !== null);
  const allowed = tasks.every((task) => task.agentAllowed);
  const subtasks = tasks.filter((task) => task.parentId !== null);

  /** How many open subtasks these tasks have that aren't changed along with them. */
  const openSubtasks = (which: Task[]) =>
    which.reduce((count, task) => {
      const { total, done, cancelled } = task.subtaskProgress;
      const included = which.filter((other) => other.parentId === task.id && isOpen(other));
      return count + total - done - cancelled - included.length;
    }, 0);

  function setStatus(which: Task[], status: TaskStatus) {
    const changed = which.filter((task) => task.status !== status);
    const category = statuses.category(status);
    if (category && isClosedCategory(category) && openSubtasks(changed) > 0)
      setAsking({ status, tasks: changed });
    else change(changed, { status });
  }

  function answer(closeOpenSubtasks: boolean) {
    if (asking) change(asking.tasks, { status: asking.status, closeOpenSubtasks });
    setAsking(null);
  }

  const left = asking ? openSubtasks(asking.tasks) : 0;
  const cancelling = asking !== null && statuses.category(asking.status) === "cancelled";

  return (
    <Paper
      withBorder
      shadow="md"
      radius="lg"
      px="sm"
      py={8}
      className={classes.batchBar}
      role="toolbar"
      aria-label="Selected tasks"
    >
      <Group justify="space-between" wrap="nowrap" mb={8}>
        <Text size="sm" fw={600}>
          {tasks.length} selected
        </Text>
        <Group gap={6} wrap="nowrap">
          {onSelectAll && (
            <Button
              size="compact-xs"
              variant="subtle"
              className={classes.glow}
              onClick={onSelectAll}
            >
              Select all
            </Button>
          )}
          <CloseButton size="sm" onClick={onClear} aria-label="Clear the selection" />
        </Group>
      </Group>
      <Group gap={6}>
        {open.length > 0 ? (
          <Button
            {...BUTTON}
            leftSection={<IconCircleCheck size={14} />}
            onClick={() => setStatus(open, statuses.defaultKey("done"))}
          >
            Mark done
          </Button>
        ) : (
          <Button
            {...BUTTON}
            leftSection={<IconArrowBackUp size={14} />}
            onClick={() => setStatus(tasks, statuses.defaultKey("todo"))}
          >
            Reopen
          </Button>
        )}
        <Menu position="top-start" withinPortal>
          <Menu.Target>
            <Button {...BUTTON} rightSection={<IconChevronDown size={12} />}>
              Status
            </Button>
          </Menu.Target>
          <Menu.Dropdown>
            {statuses.active.map((status) => (
              <Menu.Item
                key={status.key}
                leftSection={<ColorSwatch color={colorCss(status.color)} size={10} />}
                onClick={() => setStatus(tasks, status.key)}
              >
                {status.label}
              </Menu.Item>
            ))}
          </Menu.Dropdown>
        </Menu>
        <Menu position="top-start" withinPortal>
          <Menu.Target>
            <Button {...BUTTON} rightSection={<IconChevronDown size={12} />}>
              Priority
            </Button>
          </Menu.Target>
          <Menu.Dropdown>
            {TASK_PRIORITIES.toReversed().map((priority) => (
              <Menu.Item
                key={priority}
                leftSection={
                  <IconFlag3Filled
                    size={14}
                    color={`var(--mantine-color-${PRIORITY_COLORS[priority]}-filled)`}
                  />
                }
                onClick={() => change(tasks, { priority })}
              >
                {TASK_PRIORITY_LABELS[priority]}
              </Menu.Item>
            ))}
          </Menu.Dropdown>
        </Menu>
        {open.length > 0 && (
          <Button
            {...BUTTON}
            leftSection={<IconSun size={14} />}
            onClick={() => change(open, { myDay: !planned })}
          >
            {planned ? "Take off My day" : "Put on My day"}
          </Button>
        )}
        <Button
          {...BUTTON}
          leftSection={<IconRobot size={14} />}
          onClick={() => change(tasks, { agentAllowed: !allowed })}
        >
          {allowed ? "Not for an agent" : "An agent can do this"}
        </Button>
        <Button
          {...BUTTON}
          leftSection={<IconSubtask size={14} />}
          onClick={() => setGrouping(true)}
        >
          Put under a task…
        </Button>
        {subtasks.length > 0 && (
          <Button {...BUTTON} onClick={() => change(subtasks, { parentId: null })}>
            Take out of {subtasks.length === 1 ? "its" : "their"} task
          </Button>
        )}
        {canSend && open.length > 0 && (
          <Button
            {...BUTTON}
            leftSection={<IconRobot size={14} />}
            onClick={() => setSendTasks(open.map((task) => task.id))}
          >
            Send to agent…
          </Button>
        )}
      </Group>

      {grouping && (
        <GroupTasksModal tasks={tasks} onClose={() => setGrouping(false)} onDone={onClear} />
      )}
      <Modal
        opened={asking !== null}
        onClose={() => setAsking(null)}
        title={cancelling ? "Cancel the open subtasks too?" : "Mark the open subtasks done too?"}
        centered
        size={500}
      >
        <Text size="sm">
          The selected tasks still have {left} open {left === 1 ? "subtask" : "subtasks"}. Left
          open, they show in the Open list on their own.
        </Text>
        <FormActions mt="md">
          <Button variant="default" onClick={() => setAsking(null)}>
            Back
          </Button>
          <Button variant="default" onClick={() => answer(false)}>
            Leave {left === 1 ? "it" : "them"} open
          </Button>
          <Button color={cancelling ? "red" : undefined} onClick={() => answer(true)}>
            {cancelling ? "Cancel" : "Mark"} {left === 1 ? "it" : "them"}
            {cancelling ? " too" : " done too"}
          </Button>
        </FormActions>
      </Modal>
    </Paper>
  );
}
