import { Alert, Center, Drawer, Loader } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { useTask } from "../../api/tasks";
import { NewTaskForm } from "./NewTask";
import { TaskEditor } from "./TaskEditor";
import { getNewTaskDefaults, useOpenTask } from "./useOpenTask";

/**
 * The side panel showing the task named in the address bar (?task=12), on any page. With
 * ?task=new it shows the New task form.
 */
export function TaskDrawer() {
  const { openTaskId, isNewTask, closeTask } = useOpenTask();
  const task = useTask(openTaskId);
  const isPhone = useMediaQuery("(max-width: 48em)");

  return (
    <Drawer
      opened={openTaskId !== null || isNewTask}
      onClose={() => closeTask()}
      position="right"
      size={isPhone ? "100%" : 600}
      title={
        isNewTask
          ? getNewTaskDefaults().parentId
            ? "New subtask"
            : "New task"
          : openTaskId
            ? `Task #${openTaskId}`
            : undefined
      }
      padding="lg"
    >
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
    </Drawer>
  );
}
