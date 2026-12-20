import { Anchor, Group, Stack, Text } from "@mantine/core";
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
 * Everything that happened to the task, oldest first: one compact line per change, what happened
 * on the left and when on the right (the exact time, how long ago on hover).
 */
export function TaskHistory({ events }: { events: TaskEvent[] }) {
  const describe = useDescribeTaskEvent();
  const [showAll, setShowAll] = useState(false);
  const hidden = showAll ? 0 : hiddenCount(events);
  const shown = events.slice(hidden);

  return (
    <>
      {hidden > 0 && (
        <Group mb={6}>
          <Anchor component="button" size="xs" onClick={() => setShowAll(true)}>
            Show all, {hidden} earlier {hidden === 1 ? "change" : "changes"}
          </Anchor>
        </Group>
      )}
      {showAll && hiddenCount(events) > 0 && (
        <Group mb={6}>
          <Anchor component="button" size="xs" onClick={() => setShowAll(false)}>
            Show only the latest {SHOWN_AT_FIRST}
          </Anchor>
        </Group>
      )}
      <Stack gap={2}>
        {shown.map((event) => (
          <Group key={event.id} gap="sm" wrap="nowrap" align="baseline" justify="space-between">
            <Text size="sm" style={{ minWidth: 0, overflowWrap: "anywhere" }}>
              {describe(event)}
            </Text>
            <Text
              size="xs"
              c="dimmed"
              title={fromNow(event.createdAt)}
              style={{ flexShrink: 0, whiteSpace: "nowrap" }}
            >
              {formatDateTime(event.createdAt)}
            </Text>
          </Group>
        ))}
      </Stack>
    </>
  );
}

/** How many of the earliest changes are left out until Show all. */
const hiddenCount = (events: TaskEvent[]) =>
  events.length <= SHOWN_AT_FIRST + 1 ? 0 : events.length - SHOWN_AT_FIRST;
