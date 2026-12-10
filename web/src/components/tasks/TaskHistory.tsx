import { Text, Timeline } from "@mantine/core";
import { TASK_DATE_LABELS, type TaskEvent } from "@workhub/shared";
import { useStatuses } from "../../api/taskStatuses";
import { formatDateTime, fromNow } from "../../lib/format";

/** One line of the history, e.g. "To do to In progress" or "Started date changed from … to …". */
function describe(event: TaskEvent, label: (key: string) => string): string {
  const status = (value: TaskEvent["toStatus"]) => label(value ?? "todo");
  switch (event.type) {
    case "created":
      return `Created as ${status(event.toStatus)}`;
    case "status_changed":
      return `${status(event.fromStatus)} to ${status(event.toStatus)}`;
    case "date_changed": {
      const what = `${TASK_DATE_LABELS[event.field ?? "createdAt"]} date`;
      if (!event.toValue) return `${what} cleared (was ${formatDateTime(event.fromValue!)})`;
      if (!event.fromValue) return `${what} set to ${formatDateTime(event.toValue)}`;
      return `${what} changed from ${formatDateTime(event.fromValue)} to ${formatDateTime(event.toValue)}`;
    }
  }
}

/** Everything that happened to the task, oldest first, with exact times. */
export function TaskHistory({ events }: { events: TaskEvent[] }) {
  // Retired statuses are in the list too, so old entries keep their names.
  const { label } = useStatuses();
  return (
    <Timeline bulletSize={12} lineWidth={2} active={events.length - 1}>
      {events.map((event) => (
        <Timeline.Item key={event.id} title={<Text size="sm">{describe(event, label)}</Text>}>
          <Text size="xs" c="dimmed" title={fromNow(event.createdAt)}>
            {formatDateTime(event.createdAt)}
          </Text>
        </Timeline.Item>
      ))}
    </Timeline>
  );
}
