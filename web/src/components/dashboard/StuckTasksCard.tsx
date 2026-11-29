import { Anchor, Stack, Text } from "@mantine/core";
import type { Task } from "@workhub/shared";
import { Link } from "react-router";
import { TaskRow } from "../tasks/TaskRow";
import { DashboardCard } from "./DashboardCard";

interface StuckTasksCardProps {
  /** The tasks stuck the longest, longest first (the API sends up to 5). */
  tasks: Task[];
  /** How many tasks are stuck in all. */
  total: number;
  stuckAfterDays: number;
}

/** The tasks that have waited longest for a status change, to unblock or close. */
export function StuckTasksCard({ tasks, total, stuckAfterDays }: StuckTasksCardProps) {
  return (
    <DashboardCard
      title="Stuck the longest"
      description={`In progress or waiting, with no status change for ${stuckAfterDays} days or more.`}
      action={
        total > tasks.length && (
          <Anchor
            component={Link}
            to="/tasks?view=stuck"
            size="sm"
            style={{ whiteSpace: "nowrap" }}
          >
            All {total}
          </Anchor>
        )
      }
    >
      {tasks.length === 0 ? (
        <Text size="sm" c="dimmed">
          Nothing is stuck. Nice.
        </Text>
      ) : (
        <Stack gap={6}>
          {tasks.map((task) => (
            <TaskRow key={task.id} task={task} />
          ))}
        </Stack>
      )}
    </DashboardCard>
  );
}
