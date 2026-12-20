import {
  ActionIcon,
  Anchor,
  Button,
  Group,
  Paper,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from "@mantine/core";
import { DatePickerInput, TimeInput } from "@mantine/dates";
import { IconPencil, IconPlus, IconRobot, IconTrash } from "@tabler/icons-react";
import { formatDuration, secondsBetween, type TaskDetail, type TimeEntry } from "@workhub/shared";
import dayjs from "dayjs";
import { useState } from "react";
import { undoDelete } from "../../api/notifications";
import { useAddTimeEntry, useDeleteTimeEntry, useUpdateTimeEntry } from "../../api/tasks";
import { formatClock, todayDate } from "../../lib/format";
import { useNow } from "../../lib/useNow";
import { notifyDeleted } from "../notifyDeleted";
import { KEEP_PANEL_ON_ESCAPE } from "./keepPanel";
import { useExpandAll } from "./expandAll";
import { TimerButton } from "./TimerButton";

/**
 * The time spent on a task (#86): the timer, the total, and each stretch of work with its note,
 * newest first. Time can be added by hand, and each entry corrected or deleted.
 */
export function TimeTracking({ task }: { task: TaskDetail }) {
  const now = useNow(task.timerStartedAt ? 1000 : 60_000);
  const [adding, setAdding] = useState(false);
  const running = task.timerStartedAt ? secondsBetween(task.timerStartedAt, now.toISOString()) : 0;
  const subtasks = task.subtasks.reduce(
    (sum, subtask) =>
      sum +
      subtask.trackedSeconds +
      (subtask.timerStartedAt ? secondsBetween(subtask.timerStartedAt, now.toISOString()) : 0),
    0,
  );
  const total = task.trackedSeconds + running;
  // The latest few entries, newest first, unless Show all or the panel's Expand all.
  const expandAll = useExpandAll();
  const [showAll, setShowAll] = useState(false);
  const all = expandAll || showAll || task.timeEntries.length <= ENTRIES_SHOWN_AT_FIRST + 1;
  const shownEntries = all ? task.timeEntries : task.timeEntries.slice(0, ENTRIES_SHOWN_AT_FIRST);
  const hiddenEntries = task.timeEntries.length - shownEntries.length;

  return (
    <Stack gap="xs">
      <Group gap="sm">
        <TimerButton task={task} large />
        <Text size="sm" c={total > 0 ? undefined : "dimmed"}>
          {total > 0 ? `${formatDuration(total)} in all` : "No time tracked yet"}
        </Text>
        {subtasks > 0 && (
          <Text size="sm" c="dimmed">
            · {formatDuration(subtasks)} on subtasks, {formatDuration(total + subtasks)} with them
          </Text>
        )}
      </Group>

      {task.timeEntries.length > 0 && (
        <Paper withBorder radius="md" p={0}>
          <Stack gap={0}>
            {shownEntries.map((entry, index) => (
              <EntryLine key={entry.id} entry={entry} now={now} first={index === 0} />
            ))}
          </Stack>
        </Paper>
      )}
      {hiddenEntries > 0 && (
        <Anchor component="button" size="xs" w="fit-content" onClick={() => setShowAll(true)}>
          Show all, {hiddenEntries} older {hiddenEntries === 1 ? "entry" : "entries"}
        </Anchor>
      )}

      {adding ? (
        <EntryForm taskId={task.id} onDone={() => setAdding(false)} />
      ) : (
        <Button
          variant="subtle"
          size="xs"
          w="fit-content"
          leftSection={<IconPlus size={14} />}
          onClick={() => setAdding(true)}
        >
          Add time by hand
        </Button>
      )}
    </Stack>
  );
}

/** How many time entries a task shows before Show all. */
const ENTRIES_SHOWN_AT_FIRST = 5;

function EntryLine({ entry, now, first }: { entry: TimeEntry; now: Date; first: boolean }) {
  const expandAll = useExpandAll();
  const deleteEntry = useDeleteTimeEntry();
  const [editing, setEditing] = useState(false);
  const running = entry.endedAt === null;
  const seconds = secondsBetween(entry.startedAt, entry.endedAt ?? now.toISOString());
  const start = dayjs(entry.startedAt);
  const end = entry.endedAt ? dayjs(entry.endedAt) : null;
  const sameDay = !end || end.isSame(start, "day");

  function remove() {
    const what = `Time entry of ${formatDuration(seconds)}`;
    void deleteEntry
      .mutateAsync(entry.id)
      .then(() => notifyDeleted(what, () => undoDelete(`/api/time-entries/${entry.id}/restore`)))
      .catch(() => {}); // useApiMutation already showed what went wrong
  }

  const border = first ? undefined : "1px solid var(--mantine-color-default-border)";

  if (editing) {
    return (
      <div style={{ borderTop: border, padding: "var(--mantine-spacing-xs)" }}>
        <EntryForm entry={entry} taskId={entry.taskId} onDone={() => setEditing(false)} />
      </div>
    );
  }

  return (
    <Group gap="sm" wrap="nowrap" align="flex-start" px="sm" py={6} style={{ borderTop: border }}>
      <Text size="sm" w={86} style={{ flexShrink: 0 }} c="dimmed">
        {start.format("D MMM")}
      </Text>
      <Text size="sm" w={120} style={{ flexShrink: 0, fontVariantNumeric: "tabular-nums" }}>
        {start.format("HH:mm")}–
        {end ? `${end.format("HH:mm")}${sameDay ? "" : ` (${end.format("D MMM")})`}` : "now"}
      </Text>
      <Text
        size="sm"
        fw={500}
        w={72}
        c={running ? "green" : undefined}
        style={{ flexShrink: 0, fontVariantNumeric: "tabular-nums" }}
      >
        {running ? formatClock(seconds) : formatDuration(seconds)}
      </Text>
      {entry.note === null ? (
        <Text size="sm" c="dimmed" style={{ flex: 1, minWidth: 0 }}>
          No note
        </Text>
      ) : expandAll ? (
        <Text size="sm" style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
          {entry.note}
        </Text>
      ) : (
        // One line; the whole note on hover.
        <Tooltip label={entry.note} multiline maw={360} openDelay={300} withArrow>
          <Text size="sm" truncate style={{ flex: 1, minWidth: 0 }}>
            {entry.note}
          </Text>
        </Tooltip>
      )}
      <Group gap={2} wrap="nowrap" style={{ flexShrink: 0 }}>
        {entry.agent && (
          <Tooltip label={`Tracked by ${entry.agent}`}>
            <Group c="dimmed" px={4} style={{ alignSelf: "center" }}>
              <IconRobot size={14} aria-label={`Tracked by ${entry.agent}`} />
            </Group>
          </Tooltip>
        )}
        <ActionIcon
          variant="subtle"
          color="gray"
          size="sm"
          onClick={() => setEditing(true)}
          aria-label="Edit this time"
        >
          <IconPencil size={14} />
        </ActionIcon>
        <ActionIcon
          variant="subtle"
          color="gray"
          size="sm"
          onClick={remove}
          aria-label="Delete this time"
        >
          <IconTrash size={14} />
        </ActionIcon>
      </Group>
    </Group>
  );
}

/**
 * A stretch of work as a day, a start and an end time, and a note: a new one (no `entry`), or one
 * to correct. An end earlier than the start is on the next day. A running timer has no end yet:
 * only its start and note can be changed.
 */
function EntryForm({
  taskId,
  entry,
  onDone,
}: {
  taskId: number;
  entry?: TimeEntry;
  onDone: () => void;
}) {
  const addEntry = useAddTimeEntry();
  const updateEntry = useUpdateTimeEntry();
  const running = entry !== undefined && entry.endedAt === null;
  const [day, setDay] = useState<string | null>(
    entry ? dayjs(entry.startedAt).format("YYYY-MM-DD") : todayDate(),
  );
  const [from, setFrom] = useState(entry ? dayjs(entry.startedAt).format("HH:mm") : "");
  const [to, setTo] = useState(entry?.endedAt ? dayjs(entry.endedAt).format("HH:mm") : "");
  const [note, setNote] = useState(entry?.note ?? "");
  const [error, setError] = useState<string | null>(null);

  const startedAt = day && from ? dayjs(`${day} ${from}`) : null;
  let endedAt = day && to ? dayjs(`${day} ${to}`) : null;
  const nextDay = startedAt !== null && endedAt !== null && endedAt.isBefore(startedAt);
  if (nextDay) endedAt = endedAt!.add(1, "day");
  const length = startedAt && endedAt ? formatDuration(endedAt.diff(startedAt, "second")) : null;

  function save() {
    if (!startedAt || (!running && !endedAt)) {
      setError(running ? "Give the start time." : "Give the start and end times.");
      return;
    }
    if (!running && endedAt!.isSame(startedAt)) {
      setError("The end must be after the start.");
      return;
    }
    const body = {
      startedAt: startedAt.toISOString(),
      ...(running ? {} : { endedAt: endedAt!.toISOString() }),
      note: note.trim() || null,
    };
    const options = { onSuccess: onDone };
    if (entry) updateEntry.mutate({ id: entry.id, ...body }, options);
    else addEntry.mutate({ taskId, ...body, endedAt: body.endedAt! }, options);
  }

  const keys = (event: React.KeyboardEvent) => {
    if (event.key === "Enter") save();
    if (event.key === "Escape") onDone();
  };
  const field = { size: "xs" as const, onKeyDown: keys, ...KEEP_PANEL_ON_ESCAPE };

  return (
    <Stack gap={6}>
      <Group gap="xs" align="flex-end" wrap="wrap">
        <DatePickerInput
          size="xs"
          label="Day"
          valueFormat="D MMM YYYY"
          value={day}
          onChange={setDay}
          w={130}
          maxDate={todayDate()}
        />
        <TimeInput
          {...field}
          label="From"
          value={from}
          onChange={(event) => setFrom(event.currentTarget.value)}
          w={100}
          data-autofocus
        />
        {!running && (
          <TimeInput
            {...field}
            label="To"
            value={to}
            onChange={(event) => setTo(event.currentTarget.value)}
            w={100}
          />
        )}
        <TextInput
          {...field}
          label="What did you do?"
          placeholder="Optional"
          maxLength={500}
          value={note}
          onChange={(event) => setNote(event.currentTarget.value)}
          style={{ flex: 1, minWidth: 180 }}
        />
      </Group>
      <Group gap="xs">
        <Button size="xs" onClick={save} loading={addEntry.isPending || updateEntry.isPending}>
          {entry ? "Save" : "Add"}
        </Button>
        <Button size="xs" variant="default" onClick={onDone}>
          Cancel
        </Button>
        <Text size="xs" c={error ? "red" : "dimmed"}>
          {error ??
            (running
              ? "The timer is still running."
              : length && `${length}${nextDay ? ", ending the next day" : ""}`)}
        </Text>
      </Group>
    </Stack>
  );
}
