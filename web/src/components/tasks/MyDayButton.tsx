import { ActionIcon, Tooltip } from "@mantine/core";
import { IconSun, IconSunFilled } from "@tabler/icons-react";
import { isClosedCategory, type Task } from "@workhub/shared";
import { useUpdateTask } from "../../api/tasks";
import classes from "./TaskList.module.css";

/**
 * The sun: puts a task on My day, the tasks planned for today, or takes it off again. Filled and
 * yellow while the task is there, grey otherwise. In a list row it shows when the pointer is over
 * the row (always, while the task is on My day); in the task panel (`large`) it's a circle that's
 * always there, beside the Actions menu. A done or cancelled task can't be planned, so it has no
 * button.
 */
export function MyDayButton({ task, large = false }: { task: Task; large?: boolean }) {
  const updateTask = useUpdateTask();
  // The sun changes at the click, not once the change is saved and the screen reloaded. If the
  // API refuses, it goes back.
  const planned = updateTask.isPending
    ? updateTask.variables.myDay === true
    : task.myDaySince !== null;
  if (isClosedCategory(task.statusCategory)) return null;

  const toggle = () => updateTask.mutate({ id: task.id, myDay: !planned });
  const label = planned ? "Take off My day" : "Put on My day";

  // The colour of the sun itself: the button's own yellow is nearly orange on a light page.
  const color = planned ? "var(--mantine-color-yellow-filled)" : undefined;
  const Sun = planned ? IconSunFilled : IconSun;

  return (
    <Tooltip label={label} openDelay={400}>
      <ActionIcon
        data-shortcut="myDay"
        variant={large ? "default" : "subtle"}
        color={planned ? "yellow" : "gray"}
        size={large ? 30 : "sm"}
        radius={large ? "xl" : undefined}
        // Orange adds it; dark takes it off.
        data-glow={large ? undefined : planned ? "dark" : "orange"}
        className={large ? undefined : `${classes.glow} ${planned ? "" : classes.showOnHover}`}
        c={large && !planned ? "dimmed" : undefined}
        onClick={toggle}
        aria-pressed={planned}
        aria-label={large ? label : `${label}: #${task.id}`}
      >
        <Sun size={large ? 16 : 14} color={color} />
      </ActionIcon>
    </Tooltip>
  );
}
