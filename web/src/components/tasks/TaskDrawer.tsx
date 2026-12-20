import { Alert, Box, Center, Drawer, Loader } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { useTask } from "../../api/tasks";
import { NewTaskForm } from "./NewTask";
import { TaskEditor, TaskHeader } from "./TaskEditor";
import { getNewTaskDefaults, useOpenTask } from "./useOpenTask";

/**
 * The side panel showing the task named in the address bar (?task=12), on any page. With
 * ?task=new it shows the New task form.
 *
 * It's built from Drawer's parts rather than one Drawer, so that a task's title and status can
 * sit in the panel's header, which stays at the top while the rest scrolls.
 */
export function TaskDrawer() {
  const { openTaskId, isNewTask, closeTask } = useOpenTask();
  const task = useTask(openTaskId);
  const isPhone = useMediaQuery("(max-width: 48em)");
  const showTask = !isNewTask && task.data;

  return (
    <Drawer.Root
      opened={openTaskId !== null || isNewTask}
      onClose={() => closeTask()}
      position="right"
      size={isPhone ? "100%" : 600}
      padding="lg"
    >
      <Drawer.Overlay />
      <Drawer.Content>
        <Drawer.Header style={{ alignItems: "flex-start" }}>
          {showTask ? (
            <Box style={{ flex: 1, minWidth: 0 }} mr="sm">
              {/* `key`: a fresh header for each task, like the editor below. */}
              <TaskHeader key={task.data.id} task={task.data} />
            </Box>
          ) : (
            <Drawer.Title>
              {isNewTask
                ? getNewTaskDefaults().parentId
                  ? "New subtask"
                  : "New task"
                : openTaskId
                  ? `Task #${openTaskId}`
                  : undefined}
            </Drawer.Title>
          )}
          <Drawer.CloseButton />
        </Drawer.Header>
        <Drawer.Body>
          {isNewTask ? (
            <NewTaskForm />
          ) : task.isError ? (
            <Alert color="red" title="Couldn't load this task">
              {task.error.message}
            </Alert>
          ) : task.data ? (
            // `key` gives each task a fresh editor, so drafts never leak from one task to another.
            <TaskEditor key={task.data.id} task={task.data} />
          ) : (
            <Center py="xl">
              <Loader />
            </Center>
          )}
        </Drawer.Body>
      </Drawer.Content>
    </Drawer.Root>
  );
}
