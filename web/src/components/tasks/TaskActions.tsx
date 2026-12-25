import { Button, Group, Menu } from "@mantine/core";
import {
  IconArrowBarUp,
  IconChevronDown,
  IconSubtask,
  IconSun,
  IconSunFilled,
} from "@tabler/icons-react";
import { isClosedCategory, type Task } from "@workhub/shared";
import { useState } from "react";
import { useUpdateTask } from "../../api/tasks";
import { GroupTasksModal } from "./GroupTasksModal";
import { MyDayButton } from "./MyDayButton";

/**
 * The task panel's "Actions" menu: My day, and moving the task under another one or out of its
 * parent. An action that doesn't fit the task isn't listed, and with none there's no button.
 */
export function TaskActions({ task }: { task: Task }) {
  const updateTask = useUpdateTask();
  const [grouping, setGrouping] = useState(false);
  const planned = task.myDaySince !== null;
  const canPlan = !isClosedCategory(task.statusCategory);
  const isSubtask = task.parentId !== null;
  // Subtasks are one level deep, so a task that has its own can't go under another.
  const canGoUnder = task.subtaskProgress.total === 0;
  if (!canPlan && !isSubtask && !canGoUnder) return null;
  const toggleMyDay = () => updateTask.mutate({ id: task.id, myDay: !planned });

  return (
    <>
      <Group gap={6} wrap="nowrap" ml="auto">
        <MyDayButton task={task} large />
        <Menu position="bottom-end" withinPortal>
          <Menu.Target>
            <Button variant="default" size="xs" rightSection={<IconChevronDown size={12} />}>
              Actions
            </Button>
          </Menu.Target>
          <Menu.Dropdown>
            {canPlan && (
              <Menu.Item
                leftSection={planned ? <IconSunFilled size={14} /> : <IconSun size={14} />}
                onClick={toggleMyDay}
              >
                {planned ? "Take off My day" : "Put on My day"}
              </Menu.Item>
            )}
            {canGoUnder && (
              <Menu.Item leftSection={<IconSubtask size={14} />} onClick={() => setGrouping(true)}>
                {isSubtask ? "Change parent task…" : "Put under a task…"}
              </Menu.Item>
            )}
            {isSubtask && (
              <Menu.Item
                leftSection={<IconArrowBarUp size={14} />}
                onClick={() => updateTask.mutate({ id: task.id, parentId: null })}
              >
                Take out of its task
              </Menu.Item>
            )}
          </Menu.Dropdown>
        </Menu>
      </Group>
      {grouping && <GroupTasksModal tasks={[task]} onClose={() => setGrouping(false)} />}
    </>
  );
}
