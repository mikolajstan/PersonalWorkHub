import { Button, Modal, Text } from "@mantine/core";
import { IconTrash } from "@tabler/icons-react";
import type { TaskDetail } from "@workhub/shared";
import { useState } from "react";
import { queryClient } from "../../api/queryClient";
import { useDeleteTaskPermanently } from "../../api/tasks";
import { useOpenTask } from "./useOpenTask";
import { FormActions } from "../Buttons";

/**
 * "Delete permanently", next to Reopen on a cancelled task (#76): for a task that should never
 * have been there, such as a test. It asks first, since it can't be undone.
 */
export function DeleteTaskButton({ task }: { task: TaskDetail }) {
  const [asking, setAsking] = useState(false);
  const deleteTask = useDeleteTaskPermanently();
  const { openTask, closeTask } = useOpenTask();
  const subtasks = task.subtasks.length;

  function remove() {
    deleteTask
      .mutateAsync(task.id)
      .then(() => {
        setAsking(false);
        // Leave the panel before everything reloads: the task isn't there to load any more. A
        // subtask goes back to its parent.
        if (task.parentId !== null) openTask(task.parentId, { replace: true });
        else closeTask({ replace: true });
        // The panel stays on screen while it slides away, so don't ask for the task again:
        // reload everything else, and forget it.
        const isThisTask = (key: readonly unknown[]) => key[0] === "task" && key[1] === task.id;
        queryClient.removeQueries({ predicate: (query) => isThisTask(query.queryKey) });
        return queryClient.invalidateQueries({
          predicate: (query) => !isThisTask(query.queryKey),
        });
      })
      .catch(() => {}); // the mutation already showed what went wrong
  }

  return (
    <>
      <Button
        variant="subtle"
        color="red"
        size="xs"
        leftSection={<IconTrash size={14} />}
        onClick={() => setAsking(true)}
      >
        Delete permanently
      </Button>
      <Modal
        opened={asking}
        onClose={() => setAsking(false)}
        title="Delete this task permanently?"
        centered
        size={460}
        // Above the task panel.
        zIndex={300}
      >
        <Text size="sm">
          “{task.title}” will be removed for good, with its notes, checklist and history
          {subtasks > 0 ? `, and its ${subtasks === 1 ? "subtask" : `${subtasks} subtasks`}` : ""}.
          This can't be undone.
        </Text>
        <FormActions mt="md">
          <Button variant="default" onClick={() => setAsking(false)}>
            Keep it
          </Button>
          <Button color="red" onClick={remove} loading={deleteTask.isPending}>
            Delete permanently
          </Button>
        </FormActions>
      </Modal>
    </>
  );
}
