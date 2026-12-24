import { Alert, Box, Center, Drawer, Loader, Text } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { useTask } from "../../api/tasks";
import { useOverlay } from "../../shortcuts/overlays";
import { NewTaskForm } from "./NewTask";
import { TaskEditor, TaskHeader } from "./TaskEditor";
import { sendWindowRef, useSendTasks } from "./sendWindow";
import { getNewTaskDefaults, useOpenTask } from "./useOpenTask";

/**
 * The task panel as a drawer over the page, on windows too narrow for it to sit beside the page
 * (see DockedTaskPanel). It shows the task named in the address bar (?task=12), on any page, or
 * the New task form with ?task=new.
 *
 * It's built from Drawer's parts rather than one Drawer, so that a task's title and status can
 * sit in the panel's header, which stays at the top while the rest scrolls.
 */
export function TaskDrawer() {
  const { openTaskId, isNewTask, closeTask } = useOpenTask();
  const isPhone = useMediaQuery("(max-width: 48em)");
  const overlay = useOverlay();
  const sending = useSendTasks() !== null;

  return (
    <Drawer.Root
      opened={openTaskId !== null || isNewTask}
      onClose={() => closeTask()}
      position="right"
      size={isPhone ? "100%" : 600}
      padding="lg"
      // Escape in the command bar, the list of shortcuts or the Send to agent window closes just that.
      closeOnEscape={overlay === null && !sending}
      // That window is over the drawer but not in it, and has to scroll.
      removeScrollProps={{ shards: [sendWindowRef] }}
    >
      <Drawer.Overlay />
      <Drawer.Content data-task-panel>
        <Drawer.Header style={{ alignItems: "flex-start" }}>
          <TaskPanelTitle taskId={openTaskId} isNewTask={isNewTask} />
          <Drawer.CloseButton />
        </Drawer.Header>
        <Drawer.Body>
          <TaskPanelBody taskId={openTaskId} isNewTask={isNewTask} />
        </Drawer.Body>
      </Drawer.Content>
    </Drawer.Root>
  );
}

interface PanelProps {
  /** The task to show, or null for none. */
  taskId: number | null;
  /** Shows the New task form instead of a task. */
  isNewTask: boolean;
  /**
   * The panel is sliding away: show what's loaded, but don't load the task again. It may be gone,
   * just deleted.
   */
  closing?: boolean;
}

/** The top of the task panel: the task's number, title and status, or what the panel is for. */
export function TaskPanelTitle({ taskId, isNewTask, closing }: PanelProps) {
  const task = useTask(isNewTask ? null : taskId, { enabled: !closing });

  if (!isNewTask && task.data)
    return (
      <Box style={{ flex: 1, minWidth: 0 }} mr="sm">
        {/* `key`: a fresh header for each task, like the editor below. */}
        <TaskHeader key={task.data.id} task={task.data} />
      </Box>
    );
  return (
    <Text component="h2" fz="lg" fw={600} lh={1.4} m={0} style={{ flex: 1 }}>
      {isNewTask
        ? getNewTaskDefaults().parentId
          ? "New subtask"
          : "New task"
        : taskId
          ? `Task #${taskId}`
          : undefined}
    </Text>
  );
}

/** The rest of the task panel: the task's editor, or the New task form. */
export function TaskPanelBody({ taskId, isNewTask, closing }: PanelProps) {
  const task = useTask(isNewTask ? null : taskId, { enabled: !closing });

  if (isNewTask) return <NewTaskForm />;
  if (task.isError)
    return (
      <Alert color="red" title="Couldn't load this task">
        {task.error.message}
      </Alert>
    );
  if (task.data)
    // `key` gives each task a fresh editor, so drafts never leak from one task to another.
    return <TaskEditor key={task.data.id} task={task.data} />;
  return (
    <Center py="xl">
      <Loader />
    </Center>
  );
}
