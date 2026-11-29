import { Alert, Center, Drawer, Loader } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { useTask } from "../../api/tasks";
import { TaskEditor } from "./TaskEditor";
import { useOpenTask } from "./useOpenTask";

/** The side panel showing the task named in the address bar (?task=12), on any page. */
export function TaskDrawer() {
  const { openTaskId, closeTask } = useOpenTask();
  const task = useTask(openTaskId);
  const isPhone = useMediaQuery("(max-width: 48em)");

  return (
    <Drawer
      opened={openTaskId !== null}
      onClose={closeTask}
      position="right"
      size={isPhone ? "100%" : 600}
      title={openTaskId ? `Task #${openTaskId}` : undefined}
      padding="lg"
    >
      {task.isError ? (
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
    </Drawer>
  );
}
