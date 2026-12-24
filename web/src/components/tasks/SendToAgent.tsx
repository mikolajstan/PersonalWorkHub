import {
  ActionIcon,
  Alert,
  Box,
  Button,
  CloseButton,
  FloatingWindow,
  Group,
  Loader,
  Text,
  Tooltip,
} from "@mantine/core";
import { useWindowEvent } from "@mantine/hooks";
import { IconRobot } from "@tabler/icons-react";
import { isClosedCategory, type Task, type TerminalStatus } from "@workhub/shared";
import { useState } from "react";
import { useTaskDetails } from "../../api/tasks";
import { useTerminalStatus } from "../../api/terminal";
import { isTaskDrawer, layersOnScreen } from "../../shortcuts/layers";
import { SendBatchForm } from "./SendBatchForm";
import { SendForm } from "./SendForm";
import sendClasses from "./SendToAgent.module.css";
import { sendWindowRef, setSendTasks, useSendTasks } from "./sendWindow";
import classes from "./TaskList.module.css";

/** Whether tasks can be sent to an agent: the terminal is on, and runs claude. */
export function useCanSend() {
  const terminal = useTerminalStatus().data;
  return !!terminal?.enabled && terminal.available && terminal.chats;
}

/**
 * "Send to agent": opens a window to say what the agent should do (and when to wait for you), then
 * starts a claude chat on the task in the terminal. In a list row (small) it's always there on a
 * task marked for an agent, and shows on the others when the pointer is over the row; in the task
 * panel (`large`) it's a full button. It's there while the terminal runs claude, and only for tasks
 * that aren't closed.
 */
export function SendToAgentButton({ task, large = false }: { task: Task; large?: boolean }) {
  const canSend = useCanSend();
  if (!canSend || isClosedCategory(task.statusCategory)) return null;

  return large ? (
    <Button
      variant="light"
      size="xs"
      leftSection={<IconRobot size={14} />}
      onClick={() => setSendTasks([task.id])}
    >
      Send to agent
    </Button>
  ) : (
    <Tooltip label="Send to an agent" openDelay={400}>
      <ActionIcon
        variant="subtle"
        color={task.agentAllowed ? undefined : "gray"}
        size="sm"
        className={`${classes.glow} ${task.agentAllowed ? "" : classes.showOnHover}`}
        onClick={() => setSendTasks([task.id])}
        aria-label={`Send #${task.id} to an agent`}
      >
        <IconRobot size={14} />
      </ActionIcon>
    </Tooltip>
  );
}

/** The window's size at first, and the least it can be made. */
const SIZE = { width: 560, height: 680 };
const MIN = { width: 340, height: 300 };
/** The least room between the window and the screen's edges when it opens. */
const GAP = 24;

/**
 * The window "Send to agent" opens, once for the whole app (AppLayout), for one task or for several
 * selected in a list. It floats over the page without covering or blurring it: the page stays
 * usable. It opens in the middle, is dragged by its title, and resized from its corner.
 */
export function SendToAgentWindow() {
  const taskIds = useSendTasks();
  const status = useTerminalStatus().data;
  if (taskIds === null || !status) return null;
  return <SendWindow key={taskIds.join()} taskIds={taskIds} status={status} />;
}

const close = () => setSendTasks(null);

function SendWindow({ taskIds, status }: { taskIds: number[]; status: TerminalStatus }) {
  const { tasks, error } = useTaskDetails(taskIds);
  const title =
    taskIds.length === 1
      ? `Send task #${taskIds[0]} to an agent`
      : `Send ${taskIds.length} tasks to an agent`;
  // Read once: where it opens depends on the screen at that moment.
  const [start] = useState(() => {
    const width = Math.min(SIZE.width, window.innerWidth - 2 * GAP);
    const height = Math.min(SIZE.height, window.innerHeight - 2 * GAP);
    return {
      width,
      height,
      left: Math.round((window.innerWidth - width) / 2),
      top: Math.round((window.innerHeight - height) / 2),
    };
  });

  useWindowEvent("keydown", (event) => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    // In a field Escape leaves the field first (lib/escapeLeavesFields.ts); a menu, a list or a
    // dialog that's open closes first too.
    if (event.target instanceof Element && event.target.matches("input, textarea")) return;
    if (layersOnScreen().some((layer) => !isTaskDrawer(layer))) return;
    event.preventDefault();
    close();
  });

  return (
    <FloatingWindow
      ref={sendWindowRef}
      data-send-window
      role="dialog"
      aria-label={title}
      withBorder
      shadow="xl"
      radius="lg"
      // Over the task drawer (200), under the questions asked on top of it (300).
      zIndex={250}
      initialPosition={{ top: start.top, left: start.left }}
      dimensions={{
        initialWidth: start.width,
        initialHeight: start.height,
        minWidth: Math.min(MIN.width, start.width),
        minHeight: Math.min(MIN.height, start.height),
      }}
      dragHandleSelector="[data-drag-handle]"
      excludeDragHandleSelector="button"
      className={sendClasses.window}
    >
      <Group
        data-drag-handle
        className={sendClasses.title}
        justify="space-between"
        wrap="nowrap"
        px="md"
        py="sm"
      >
        <Text fw={600}>{title}</Text>
        <CloseButton onClick={close} aria-label="Close" />
      </Group>
      <Box px="md" className={sendClasses.body}>
        {error ? (
          <Alert color="red" title="Couldn't load this task" mb="md">
            {error.message}
          </Alert>
        ) : !tasks ? (
          <Group justify="center" p="lg">
            <Loader size="sm" />
          </Group>
        ) : tasks.length === 1 ? (
          <SendForm task={tasks[0]!} status={status} onClose={close} />
        ) : (
          <SendBatchForm tasks={tasks} status={status} onClose={close} />
        )}
      </Box>
      <FloatingWindow.ResizeHandle className={sendClasses.resize} aria-label="Resize the window" />
    </FloatingWindow>
  );
}
