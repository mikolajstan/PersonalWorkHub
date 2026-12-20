import { Anchor, Group, Text, Timeline } from "@mantine/core";
import { describeTaskEvent, type TaskEvent } from "@workhub/shared";
import { useCallback, useState } from "react";
import { useStatuses } from "../../api/taskStatuses";
import { formatDate, formatDateTime, fromNow } from "../../lib/format";

/**
 * Turns a history entry into words, e.g. "Status changed from To do to In progress" or
 * `Note "Findings" added`. The server log uses the same words (shared/src/task-history.ts).
 */
export function useDescribeTaskEvent(): (event: TaskEvent) => string {
  // Retired statuses are in the list too, so old entries keep their names.
  const { label } = useStatuses();
  return useCallback(
    (event: TaskEvent) =>
      describeTaskEvent(event, { statusLabel: label, dateTime: formatDateTime, date: formatDate }),
    [label],
  );
}

/** A long history starts with only its latest entries. */
const SHOWN_AT_FIRST = 5;

/**
 * Everything that happened to the task, oldest first, on a timeline with exact times (how long ago
 * on hover). A long history starts with its latest changes, and a button shows the earlier ones.
 */
export function TaskHistory({ events }: { events: TaskEvent[] }) {
  const describe = useDescribeTaskEvent();
  const [showAll, setShowAll] = useState(false);
  const hidden = showAll ? 0 : hiddenCount(events);
  const shown = events.slice(hidden);

  return (
    <>
      {hidden > 0 && (
        <Group mb="sm">
          <Anchor component="button" size="xs" onClick={() => setShowAll(true)}>
            Show {hidden} earlier {hidden === 1 ? "change" : "changes"}
          </Anchor>
        </Group>
      )}
      {showAll && hiddenCount(events) > 0 && (
        <Group mb="sm">
          <Anchor component="button" size="xs" onClick={() => setShowAll(false)}>
            Show only the latest {SHOWN_AT_FIRST}
          </Anchor>
        </Group>
      )}
      <Timeline bulletSize={12} lineWidth={2} active={shown.length - 1}>
        {shown.map((event) => (
          <Timeline.Item key={event.id} title={<Text size="sm">{describe(event)}</Text>}>
            <Text size="xs" c="dimmed" title={fromNow(event.createdAt)}>
              {formatDateTime(event.createdAt)}
            </Text>
          </Timeline.Item>
        ))}
      </Timeline>
    </>
  );
}

/** How many of the earliest changes are left out until Show all. */
const hiddenCount = (events: TaskEvent[]) =>
  events.length <= SHOWN_AT_FIRST + 1 ? 0 : events.length - SHOWN_AT_FIRST;
