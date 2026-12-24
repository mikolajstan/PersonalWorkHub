import { ActionIcon, Button, Tooltip } from "@mantine/core";
import { IconSun, IconSunFilled } from "@tabler/icons-react";
import { isClosedCategory, type Task } from "@workhub/shared";
import { useUpdateTask } from "../../api/tasks";
import classes from "./TaskList.module.css";

/**
 * Puts a task on My day, the tasks planned for today, or takes it off again. A sun: filled and
 * yellow while the task is there. In a list row it shows when the pointer is over the row (always,
 * while the task is on My day); in the task panel (`large`) it's a full button. A done or
 * cancelled task can't be planned, so it has no button.
 */
export function MyDayButton({ task, large = false }: { task: Task; large?: boolean }) {
  const updateTask = useUpdateTask();
  const planned = task.myDaySince !== null;
  if (isClosedCategory(task.statusCategory)) return null;

  const toggle = () => updateTask.mutate({ id: task.id, myDay: !planned });
  const label = planned ? "Take off My day" : "Put on My day";

  return large ? (
    <Button
      data-shortcut="myDay"
      variant={planned ? "light" : "default"}
      color={planned ? "yellow" : undefined}
      size="xs"
      leftSection={planned ? <IconSunFilled size={14} /> : <IconSun size={14} />}
      loading={updateTask.isPending}
      onClick={toggle}
      aria-pressed={planned}
    >
      {planned ? "On My day" : "Put on My day"}
    </Button>
  ) : (
    <Tooltip label={label} openDelay={400}>
      <ActionIcon
        data-shortcut="myDay"
        variant="subtle"
        color={planned ? "yellow" : "gray"}
        size="sm"
        // Orange adds it; dark takes it off.
        data-glow={planned ? "dark" : "orange"}
        className={`${classes.glow} ${planned ? "" : classes.showOnHover}`}
        loading={updateTask.isPending}
        onClick={toggle}
        aria-pressed={planned}
        aria-label={`${label}: #${task.id}`}
      >
        {planned ? <IconSunFilled size={14} /> : <IconSun size={14} />}
      </ActionIcon>
    </Tooltip>
  );
}
