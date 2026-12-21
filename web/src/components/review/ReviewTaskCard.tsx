import { Anchor, Badge, Box, Button, Card, Collapse, Group, Text, Tooltip } from "@mantine/core";
import {
  IconChevronDown,
  IconChevronRight,
  IconClockHour4,
  IconRobot,
  IconSun,
} from "@tabler/icons-react";
import { formatDuration, type ReviewTask } from "@workhub/shared";
import dayjs from "dayjs";
import { useState } from "react";
import { useStatuses } from "../../api/taskStatuses";
import { Markdown } from "../Markdown";
import { Shortened, useExpandAll } from "../tasks/expandAll";
import { useOpenTask } from "../tasks/useOpenTask";
import classes from "./review.module.css";

/** How many of a task's entries show before the "Show more entries" button. */
const SHOWN_ENTRIES = 3;

interface Props {
  task: ReviewTask;
  /** Whether the range is longer than a day, so each entry says which day it was on. */
  severalDays: boolean;
}

/**
 * One task of the review: its title and status, the time tracked on it in the range, the time
 * entries with what was done (the latest first, the first few shown), and the notes written in the
 * range under them. A task with no time tracked has only its header and notes.
 */
export function ReviewTaskCard({ task, severalDays }: Props) {
  const expandAll = useExpandAll();
  const { openTask } = useOpenTask();
  const statuses = useStatuses();
  const [moreEntries, setMoreEntries] = useState(false);
  const [showNotes, setShowNotes] = useState(false);

  const entriesOpen = expandAll || moreEntries;
  const shown = entriesOpen ? task.entries : task.entries.slice(0, SHOWN_ENTRIES);
  const hidden = task.entries.length - shown.length;
  const notesOpen = expandAll || showNotes;
  const where = [task.clientName, task.projectName].filter(Boolean).join(" · ");
  const statusColor =
    task.statusCategory === "done" ? "green" : task.statusCategory === "cancelled" ? "red" : null;
  const ended = task.endedAt ? dayjs(task.endedAt) : null;

  return (
    <Card withBorder padding={0} data-testid="review-task">
      <Group justify="space-between" align="flex-start" wrap="nowrap" p="sm" px="md">
        <div style={{ minWidth: 0 }}>
          <Anchor
            component="button"
            type="button"
            c="inherit"
            className={classes.title}
            onClick={() => openTask(task.id)}
          >
            <Text span c="dimmed" fw={500}>
              #{task.id}{" "}
            </Text>
            {task.title}
          </Anchor>
          <Group gap="xs" mt={4} wrap="wrap">
            <Badge size="sm" variant="light" color={statusColor ?? statuses.color(task.status)}>
              {ended ? `${task.statusLabel} ${ended.format("ddd D MMM, HH:mm")}` : task.statusLabel}
            </Badge>
            {where && (
              <Text size="xs" c="dimmed">
                {where}
              </Text>
            )}
            {task.parentId !== null && (
              <Anchor
                component="button"
                type="button"
                size="xs"
                c="dimmed"
                onClick={() => openTask(task.parentId!)}
              >
                subtask of #{task.parentId}
              </Anchor>
            )}
            {task.plannedDays.length > 0 && (
              <Tooltip
                label={`On My day: ${task.plannedDays.map((day) => dayjs(day).format("ddd D MMM")).join(", ")}`}
                multiline
                maw={320}
              >
                <Badge size="sm" variant="light" color="yellow" leftSection={<IconSun size={11} />}>
                  {task.plannedDays.length === 1
                    ? "On My day"
                    : `On My day · ${task.plannedDays.length} days`}
                </Badge>
              </Tooltip>
            )}
          </Group>
        </div>
        <Box ta="right" style={{ whiteSpace: "nowrap" }}>
          {task.entries.length > 0 ? (
            <>
              <Text fw={600}>{formatDuration(task.trackedSeconds)}</Text>
              <Text size="xs" c="dimmed">
                {task.entries.length} {task.entries.length === 1 ? "entry" : "entries"}
              </Text>
            </>
          ) : (
            <Text size="xs" c="dimmed">
              No time tracked
            </Text>
          )}
        </Box>
      </Group>

      {shown.map((entry) => (
        <div key={entry.id} className={classes.entry}>
          <div>
            <Text size="sm" style={{ fontVariantNumeric: "tabular-nums" }}>
              {dayjs(entry.startedAt).format("HH:mm")}–
              {entry.endedAt ? dayjs(entry.endedAt).format("HH:mm") : "now"}
            </Text>
            <Group gap={6} wrap="nowrap">
              <Text size="xs" c="dimmed">
                {severalDays && `${dayjs(entry.startedAt).format("ddd D")} · `}
                {entry.endedAt ? formatDuration(entry.seconds) : "running"}
              </Text>
              {entry.agent && (
                <Tooltip label={`Tracked by ${entry.agent}`}>
                  <IconRobot size={12} color="var(--mantine-color-dimmed)" />
                </Tooltip>
              )}
            </Group>
          </div>
          <Text
            size="sm"
            c={entry.note ? undefined : "dimmed"}
            fs={entry.note ? undefined : "italic"}
          >
            {entry.note || "No note"}
          </Text>
        </div>
      ))}
      {hidden > 0 && !entriesOpen && (
        <Box px="md" pb={6} pt={4}>
          <Button
            variant="subtle"
            size="compact-xs"
            leftSection={<IconClockHour4 size={12} />}
            onClick={() => setMoreEntries(true)}
          >
            Show {hidden} more {hidden === 1 ? "entry" : "entries"}
          </Button>
        </Box>
      )}
      {task.entries.length > SHOWN_ENTRIES && moreEntries && !expandAll && (
        <Box px="md" pb={6} pt={4}>
          <Button variant="subtle" size="compact-xs" onClick={() => setMoreEntries(false)}>
            Show only the latest {SHOWN_ENTRIES}
          </Button>
        </Box>
      )}

      {task.notes.length > 0 && (
        <div className={classes.notes}>
          <Button
            variant="subtle"
            size="compact-xs"
            leftSection={notesOpen ? <IconChevronDown size={12} /> : <IconChevronRight size={12} />}
            onClick={() => setShowNotes((value) => !value)}
            disabled={expandAll}
          >
            {task.notes.length} {task.notes.length === 1 ? "note" : "notes"} written
          </Button>
          <Collapse expanded={notesOpen}>
            {task.notes.map((note) => (
              <div key={note.id} className={classes.note}>
                <Text size="xs" c="dimmed" pt={2} style={{ fontVariantNumeric: "tabular-nums" }}>
                  {dayjs(note.createdAt).format("HH:mm")}
                </Text>
                <div>
                  <Text size="sm" fw={600}>
                    {note.label}
                  </Text>
                  <Shortened>
                    <Markdown>{note.body}</Markdown>
                  </Shortened>
                </div>
              </div>
            ))}
          </Collapse>
        </div>
      )}
    </Card>
  );
}
