import {
  ActionIcon,
  Anchor,
  Box,
  Button,
  Group,
  Paper,
  Stack,
  Text,
  Textarea,
  Tooltip,
} from "@mantine/core";
import { TimePicker } from "@mantine/dates";
import {
  IconChevronDown,
  IconChevronUp,
  IconPencil,
  IconRobot,
  IconTrash,
} from "@tabler/icons-react";
import {
  formatDuration,
  isClosedCategory,
  secondsBetween,
  type TaskDetail,
  type TimeEntry,
} from "@workhub/shared";
import { useElementSize, useMergedRef } from "@mantine/hooks";
import dayjs from "dayjs";
import { useLayoutEffect, useRef, useState } from "react";
import { undoDelete } from "../../api/notifications";
import { useAddTimeEntry, useDeleteTimeEntry, useUpdateTimeEntry } from "../../api/tasks";
import { formatClock, todayDate } from "../../lib/format";
import { useNow } from "../../lib/useNow";
import { DateReel } from "../DateReel";
import { notifyDeleted } from "../notifyDeleted";
import { KEEP_PANEL_ON_ESCAPE } from "./keepPanel";
import { useReportExpandable } from "./expandAll";
import { TimerButton } from "./TimerButton";
import { OPEN_TIME_ENTRIES, useOpenEntries } from "./useOpenEntries";
import { AddButton, FormActions } from "../Buttons";

/** Whether a task has a timer button: a closed task's timer can only be stopped. */
export const hasTimerButton = (task: TaskDetail) =>
  task.timerStartedAt !== null || !isClosedCategory(task.statusCategory);

/** The time tracked in all, beside the Time section's title, so it shows folded or not. */
export function TimeTotals({ task }: { task: TaskDetail }) {
  const now = useNow(task.timerStartedAt ? 1000 : 60_000);
  const running = task.timerStartedAt ? secondsBetween(task.timerStartedAt, now.toISOString()) : 0;
  const subtasks = task.subtasks.reduce(
    (sum, subtask) =>
      sum +
      subtask.trackedSeconds +
      (subtask.timerStartedAt ? secondsBetween(subtask.timerStartedAt, now.toISOString()) : 0),
    0,
  );
  const total = task.trackedSeconds + running;
  return (
    <Group gap={6}>
      <Text size="sm" c="dimmed" aria-hidden>
        •
      </Text>
      <Text size="sm" c={total > 0 ? undefined : "dimmed"}>
        {total > 0 ? `${formatDuration(total)} in all` : "No time tracked yet"}
      </Text>
      {subtasks > 0 && (
        <Text size="sm" c="dimmed">
          · {formatDuration(subtasks)} on subtasks, {formatDuration(total + subtasks)} with them
        </Text>
      )}
    </Group>
  );
}

/**
 * The time spent on a task (#86): the timer, the total, and each stretch of work with its note,
 * newest first. Time can be added by hand, and each entry corrected or deleted.
 */
export function TimeTracking({ task }: { task: TaskDetail }) {
  const now = useNow(task.timerStartedAt ? 1000 : 60_000);
  const [adding, setAdding] = useState(false);
  // The latest few entries, newest first, unless Show all.
  const [showAll, setShowAll] = useState(false);
  const all = showAll || task.timeEntries.length <= ENTRIES_SHOWN_AT_FIRST + 1;
  const shownEntries = all ? task.timeEntries : task.timeEntries.slice(0, ENTRIES_SHOWN_AT_FIRST);
  const hiddenEntries = task.timeEntries.length - shownEntries.length;

  return (
    <Stack gap="xs">
      {/* The same place as while the section is folded. */}
      <Group justify="space-between" gap="xs">
        {hasTimerButton(task) && <TimerButton task={task} large />}
        {!adding && (
          <Box ml="auto">
            <AddButton onClick={() => setAdding(true)}>Add time by hand</AddButton>
          </Box>
        )}
      </Group>

      {adding && <EntryForm taskId={task.id} onDone={() => setAdding(false)} />}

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
      {showAll && task.timeEntries.length > ENTRIES_SHOWN_AT_FIRST + 1 && (
        <Anchor component="button" size="xs" w="fit-content" onClick={() => setShowAll(false)}>
          Show only the latest {ENTRIES_SHOWN_AT_FIRST}
        </Anchor>
      )}
    </Stack>
  );
}

/** How many time entries a task shows before Show all. */
const ENTRIES_SHOWN_AT_FIRST = 5;

function EntryLine({ entry, now, first }: { entry: TimeEntry; now: Date; first: boolean }) {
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
      ) : (
        <EntryNote id={entry.id} note={entry.note} />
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
 * An entry's note: one line, with a button to read the whole of it when it doesn't fit. Which
 * are unfolded is remembered, like the notes' entries; the section's Expand all unfolds them all.
 */
function EntryNote({ id, note }: { id: number; note: string }) {
  const openNotes = useOpenEntries(OPEN_TIME_ENTRIES);
  const open = openNotes.isOpen(id);
  const ref = useRef<HTMLParagraphElement>(null);
  // The width changes with the panel's, and with it whether the note fits.
  const { ref: sizeRef, width } = useElementSize();
  const merged = useMergedRef(ref, sizeRef);
  const [cut, setCut] = useState(false);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    // Measured on one line, also when it starts unfolded: it still needs its button.
    const { overflow, whiteSpace } = element.style;
    element.style.overflow = "hidden";
    element.style.whiteSpace = "nowrap";
    setCut(element.scrollWidth > element.clientWidth);
    element.style.overflow = overflow;
    element.style.whiteSpace = whiteSpace;
  }, [note, width, open]);
  useReportExpandable(id, cut);

  return (
    <Group gap={4} wrap="nowrap" align="flex-start" style={{ flex: 1, minWidth: 0 }}>
      <Text
        ref={merged}
        size="sm"
        truncate={open ? undefined : true}
        style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}
      >
        {note}
      </Text>
      {cut && (
        <ActionIcon
          variant="subtle"
          color="gray"
          size="sm"
          onClick={() => openNotes.setOpen([id], !open)}
          aria-expanded={open}
          aria-label={open ? "Show less of this note" : "Show the whole note"}
        >
          {open ? <IconChevronUp size={14} /> : <IconChevronDown size={14} />}
        </ActionIcon>
      )}
    </Group>
  );
}

/**
 * Where a new stretch of work starts and ends at first: the hour we are in, from its full hour to
 * now (to the 5 minutes), since time can't end in the future. In the first quarter of an hour,
 * the whole hour before it, which has just ended.
 */
export function defaultTimes(now = dayjs()): { day: string; from: string; to: string } {
  const hour = now.startOf("hour");
  if (now.minute() < 15) {
    const start = hour.subtract(1, "hour");
    return {
      day: start.format("YYYY-MM-DD"),
      from: start.format("HH:mm"),
      to: hour.format("HH:mm"),
    };
  }
  const end = now.minute(now.minute() - (now.minute() % 5));
  return { day: hour.format("YYYY-MM-DD"), from: hour.format("HH:mm"), to: end.format("HH:mm") };
}

/**
 * A stretch of work as a day, a start and an end time, and a note: a new one (no `entry`), or one
 * to correct. Times are 24-hour, the day is picked on reels and shown as DD-MM-YYYY. An end earlier
 * than the start is on the next day. A running timer has no end yet: only its start and note can
 * be changed.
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
  const [start] = useState(() =>
    entry
      ? {
          day: dayjs(entry.startedAt).format("YYYY-MM-DD"),
          from: dayjs(entry.startedAt).format("HH:mm"),
          to: entry.endedAt ? dayjs(entry.endedAt).format("HH:mm") : "",
        }
      : defaultTimes(),
  );
  const [day, setDay] = useState(start.day);
  const [from, setFrom] = useState(start.from);
  const [to, setTo] = useState(start.to);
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
    if (event.key === "Enter") {
      event.preventDefault(); // no line break in the note
      save();
    }
  };
  const field = { size: "xs" as const, onKeyDown: keys, ...KEEP_PANEL_ON_ESCAPE };
  /** 24-hour times; the clock button opens lists of hours and minutes (5 apart) to pick from. */
  const time = { format: "24h" as const, withDropdown: true, minutesStep: 5, w: 100 };

  return (
    <Stack gap={6}>
      <Group gap="xs" align="flex-end" wrap="wrap">
        <DateReel label="Day" value={day} onChange={setDay} maxDate={todayDate()} w={130} />
        <TimePicker
          {...field}
          {...time}
          label="From"
          value={from}
          onChange={setFrom}
          hoursInputProps={{ "data-autofocus": true }}
        />
        {!running && <TimePicker {...field} {...time} label="To" value={to} onChange={setTo} />}
      </Group>
      <Textarea
        {...field}
        label="What did you do?"
        placeholder="Optional"
        maxLength={500}
        // One line that grows as the text needs more; Enter saves, so it takes no line breaks.
        autosize
        minRows={1}
        value={note}
        onChange={(event) => setNote(event.currentTarget.value.replace(/\s*\n\s*/g, " "))}
      />
      <FormActions
        // A new one is on its own in the section; one that's corrected is in the entries' box.
        boxed={entry !== undefined}
        mt={10}
        left={
          <Text size="xs" c={error ? "red" : "dimmed"}>
            {error ??
              (running
                ? "The timer is still running."
                : length && `${length}${nextDay ? ", ending the next day" : ""}`)}
          </Text>
        }
      >
        <Button size="xs" variant="default" onClick={onDone}>
          Cancel
        </Button>
        <Button size="xs" onClick={save} loading={addEntry.isPending || updateEntry.isPending}>
          {entry ? "Save" : "Add time"}
        </Button>
      </FormActions>
    </Stack>
  );
}
