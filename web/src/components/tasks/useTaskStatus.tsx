import { Button, Group, Modal, Text } from "@mantine/core";
import { isClosedCategory, type Task, type TaskStatus } from "@workhub/shared";
import { useState } from "react";
import { useUpdateTask } from "../../api/tasks";
import { useStatuses } from "../../api/taskStatuses";

/**
 * Changes a task's status. Closing a task that still has open subtasks first asks whether to
 * close them too, so none stays open without anyone noticing.
 *
 * Returns `setStatus`, and `dialog`, the question, which the component must render.
 */
export function useTaskStatus(task: Pick<Task, "id" | "title" | "subtaskProgress">) {
  const updateTask = useUpdateTask();
  const statuses = useStatuses();
  // The closing status waiting for an answer, or null when nothing is being asked.
  const [asking, setAsking] = useState<TaskStatus | null>(null);
  // Done counts done and cancelled subtasks, so the rest are open.
  const openSubtasks = task.subtaskProgress.total - task.subtaskProgress.done;

  const setStatus = (status: TaskStatus) => {
    const category = statuses.category(status);
    if (category && isClosedCategory(category) && openSubtasks > 0) setAsking(status);
    else updateTask.mutate({ id: task.id, status });
  };
  const answer = (closeOpenSubtasks: boolean) => {
    if (asking) updateTask.mutate({ id: task.id, status: asking, closeOpenSubtasks });
    setAsking(null);
  };

  const cancelling = asking !== null && statuses.category(asking) === "cancelled";
  const subtasks = openSubtasks === 1 ? "subtask" : "subtasks";
  const dialog = (
    <Modal
      opened={asking !== null}
      onClose={() => setAsking(null)}
      title={cancelling ? "Cancel the open subtasks too?" : "Mark the open subtasks done too?"}
      centered
      size={500}
      // Above the task panel, which it can be opened from.
      zIndex={300}
    >
      <Text size="sm">
        “{task.title}” still has {openSubtasks} open {subtasks}. Left open, they show in the Open
        list on their own.
      </Text>
      <Group justify="flex-end" gap="xs" mt="lg">
        <Button variant="subtle" color="gray" onClick={() => setAsking(null)}>
          Back
        </Button>
        <Button variant="default" onClick={() => answer(false)}>
          Leave {openSubtasks === 1 ? "it" : "them"} open
        </Button>
        <Button color={cancelling ? "red" : undefined} onClick={() => answer(true)}>
          {cancelling ? "Cancel" : "Mark"} {openSubtasks === 1 ? "it" : "them"}
          {cancelling ? " too" : " done too"}
        </Button>
      </Group>
    </Modal>
  );

  return { setStatus, dialog };
}
