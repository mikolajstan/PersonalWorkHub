import { Text, Timeline } from "@mantine/core";
import { TASK_STATUS_LABELS, type TaskEvent } from "@workhub/shared";
import { formatDateTime, fromNow } from "../../lib/format";

/** Everything that happened to the task, oldest first, with exact times. */
export function TaskHistory({ events }: { events: TaskEvent[] }) {
  return (
    <Timeline bulletSize={12} lineWidth={2} active={events.length - 1}>
      {events.map((event) => (
        <Timeline.Item
          key={event.id}
          title={
            <Text size="sm">
              {event.type === "created"
                ? `Created as ${TASK_STATUS_LABELS[event.toStatus ?? "todo"]}`
                : `${TASK_STATUS_LABELS[event.fromStatus ?? "todo"]} to ${TASK_STATUS_LABELS[event.toStatus ?? "todo"]}`}
            </Text>
          }
        >
          <Text size="xs" c="dimmed" title={fromNow(event.createdAt)}>
            {formatDateTime(event.createdAt)}
          </Text>
        </Timeline.Item>
      ))}
    </Timeline>
  );
}
