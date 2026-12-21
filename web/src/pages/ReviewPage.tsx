import {
  Alert,
  Badge,
  Button,
  Card,
  Collapse,
  Group,
  SegmentedControl,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import { DatePickerInput, type DatesRangeValue } from "@mantine/dates";
import { useLocalStorage } from "@mantine/hooks";
import { IconChevronDown, IconChevronRight, IconSparkles } from "@tabler/icons-react";
import { formatDuration, type Review, type ReviewTask } from "@workhub/shared";
import dayjs from "dayjs";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { useReview, useReviewSummary } from "../api/review";
import { ExpandAllContext } from "../components/tasks/expandAll";
import { ReviewTaskCard } from "../components/review/ReviewTaskCard";
import { SummaryModal } from "../components/review/SummaryModal";
import { useDraft } from "../lib/useDraft";
import {
  presetOf,
  presetRange,
  rangeLabel,
  REVIEW_PRESET_LABELS,
  REVIEW_PRESETS,
  type ReviewPreset,
  type ReviewRange,
} from "../lib/reviewRange";

type Grouping = "task" | "client";

/** The tasks grouped under their clients, the client with the latest entry first. */
function byClient(tasks: ReviewTask[]) {
  const groups = new Map<string, ReviewTask[]>();
  for (const task of tasks) {
    const name = task.clientName ?? "No client";
    groups.set(name, [...(groups.get(name) ?? []), task]);
  }
  return [...groups].map(([name, list]) => ({
    name,
    tasks: list,
    seconds: list.reduce((sum, task) => sum + task.trackedSeconds, 0),
  }));
}

/**
 * The review of past days: what was worked on, from the time tracked and the notes written. The
 * range is in the address (/review?from=2026-12-18&to=2026-12-20), yesterday when there is none.
 * The default view is a list of tasks, the one with the latest entry first, each with its entries
 * and notes; "Summarize with agent" asks a small model for a written summary of the range in a
 * pop-up, and leaves the list as it is.
 */
export function ReviewPage() {
  const [params, setParams] = useSearchParams();
  const yesterday = presetRange("yesterday");
  const range: ReviewRange = {
    from: dayjs(params.get("from"), "YYYY-MM-DD", true).isValid()
      ? params.get("from")!
      : yesterday.from,
    to: dayjs(params.get("to"), "YYYY-MM-DD", true).isValid() ? params.get("to")! : yesterday.to,
  };
  // A range can't end before it starts: a hand-edited address is read as a single day.
  if (range.to < range.from) range.to = range.from;
  const active = presetOf(range);

  const setRange = (next: ReviewRange) =>
    setParams(
      (current) => {
        const search = new URLSearchParams(current);
        // Yesterday is the default, so it keeps the address short.
        if (next.from === yesterday.from && next.to === yesterday.to) {
          search.delete("from");
          search.delete("to");
        } else {
          search.set("from", next.from);
          search.set("to", next.to);
        }
        return search;
      },
      { replace: true },
    );

  // The days picked so far: the first day of a range stays here until the last is picked.
  const [picked, setPicked] = useDraft(
    useMemo((): DatesRangeValue => [range.from, range.to], [range.from, range.to]),
  );
  const [grouping, setGrouping] = useLocalStorage<Grouping>({
    key: "workhub.reviewGrouping",
    defaultValue: "task",
  });
  const [expandAll, setExpandAll] = useState(false);
  const [showOthers, setShowOthers] = useState(false);

  const review = useReview(range.from, range.to);
  const summary = useReviewSummary();
  const [summaryOpen, setSummaryOpen] = useState(false);

  const data: Review | undefined = review.data;
  const label = rangeLabel(range);
  const severalDays = range.from !== range.to;
  const nothing = data ? data.tasks.length === 0 && data.otherTasks.length === 0 : false;

  function summarize() {
    setSummaryOpen(true);
    // Reopening the pop-up shows the summary already written for this range, so it costs nothing.
    if (summary.data?.from === range.from && summary.data.to === range.to) return;
    summary.reset();
    summary.mutate(range);
  }

  return (
    <ExpandAllContext.Provider value={expandAll}>
      <Stack>
        <div>
          <Title order={2}>Review</Title>
          <Text c="dimmed" size="sm">
            What you worked on, from your tracked time and notes.
          </Text>
        </div>

        <Group gap="xs" wrap="wrap" align="center">
          {REVIEW_PRESETS.map((preset: ReviewPreset) => (
            <Button
              key={preset}
              size="xs"
              variant={active === preset ? "light" : "default"}
              onClick={() => setRange(presetRange(preset))}
            >
              {REVIEW_PRESET_LABELS[preset]}
            </Button>
          ))}
          <DatePickerInput
            type="range"
            allowSingleDateInRange
            aria-label="Days to review"
            placeholder="Pick days"
            valueFormat="D MMM YYYY"
            maxDate={dayjs().format("YYYY-MM-DD")}
            w={250}
            size="xs"
            value={picked}
            onChange={(value) => {
              setPicked(value);
              // The page changes once the last day is picked, not after the first.
              const [first, last] = value;
              if (first && last) setRange({ from: first, to: last });
            }}
          />
        </Group>

        {review.isError && (
          <Alert color="red" title="Couldn't load the review">
            {review.error.message}
          </Alert>
        )}

        {review.isPending && (
          <Stack>
            <Skeleton h={72} radius="md" />
            <Skeleton h={160} radius="md" />
          </Stack>
        )}

        {data && (
          <Stack opacity={review.isPlaceholderData ? 0.6 : 1} gap="md">
            <Text fw={600}>{label}</Text>
            <SimpleGrid cols={{ base: 2, sm: 3, md: 5 }} spacing="sm">
              <Tile value={formatDuration(data.totals.trackedSeconds)} label="time tracked" />
              <Tile value={String(data.totals.tasksWorked)} label="tasks with time tracked" />
              <Tile value={String(data.totals.entries)} label="time entries" />
              <Tile
                value={String(data.totals.finished)}
                label={data.totals.finished === 1 ? "task finished" : "tasks finished"}
                note={data.totals.cancelled > 0 ? `${data.totals.cancelled} cancelled` : undefined}
              />
              <Tile value={String(data.totals.notes)} label="notes written" />
            </SimpleGrid>

            <Group gap="xs" wrap="wrap" data-testid="review-days">
              {data.days.map((day) =>
                day.entries > 0 ? (
                  <Badge key={day.date} size="lg" variant="default" tt="none" fw={400}>
                    <b>{dayjs(day.date).format("ddd D MMM")}</b> ·{" "}
                    {formatDuration(day.trackedSeconds)} · {day.entries}{" "}
                    {day.entries === 1 ? "entry" : "entries"}
                  </Badge>
                ) : (
                  <Badge key={day.date} size="lg" variant="outline" color="gray" tt="none" fw={400}>
                    {dayjs(day.date).format("ddd D MMM")} · nothing tracked
                  </Badge>
                ),
              )}
            </Group>

            <Group justify="space-between" wrap="wrap">
              <Group gap="sm">
                <SegmentedControl
                  size="xs"
                  value={grouping}
                  onChange={(value) => setGrouping(value as Grouping)}
                  data={[
                    { value: "task", label: "By task" },
                    { value: "client", label: "By client" },
                  ]}
                />
                <Text size="xs" c="dimmed">
                  Latest entry first
                </Text>
              </Group>
              <Group gap="xs">
                <Button variant="default" size="xs" onClick={() => setExpandAll((value) => !value)}>
                  {expandAll ? "Collapse all" : "Expand all"}
                </Button>
                <Button
                  size="xs"
                  leftSection={<IconSparkles size={14} />}
                  onClick={summarize}
                  disabled={nothing}
                >
                  Summarize with agent
                </Button>
              </Group>
            </Group>

            {nothing && (
              <Text c="dimmed" size="sm" py="md">
                Nothing was tracked, written or finished in this range.
              </Text>
            )}

            {grouping === "task" ? (
              <Stack gap="sm">
                {data.tasks.map((task) => (
                  <ReviewTaskCard key={task.id} task={task} severalDays={severalDays} />
                ))}
              </Stack>
            ) : (
              <Stack gap="lg">
                {byClient(data.tasks).map((group) => (
                  <div key={group.name}>
                    <Group gap="sm" align="baseline" mb="xs">
                      <Text fw={600} data-testid="review-client">
                        {group.name}
                      </Text>
                      <Text size="sm" c="dimmed">
                        {formatDuration(group.seconds)} · {group.tasks.length}{" "}
                        {group.tasks.length === 1 ? "task" : "tasks"}
                      </Text>
                    </Group>
                    <Stack gap="sm">
                      {group.tasks.map((task) => (
                        <ReviewTaskCard key={task.id} task={task} severalDays={severalDays} />
                      ))}
                    </Stack>
                  </div>
                ))}
              </Stack>
            )}

            {data.otherTasks.length > 0 && (
              <div>
                <Button
                  variant="subtle"
                  size="xs"
                  color="gray"
                  leftSection={
                    showOthers || expandAll ? (
                      <IconChevronDown size={14} />
                    ) : (
                      <IconChevronRight size={14} />
                    )
                  }
                  onClick={() => setShowOthers((value) => !value)}
                  disabled={expandAll}
                >
                  Other tasks: notes written, finished, cancelled or planned, no time tracked (
                  {data.otherTasks.length})
                </Button>
                <Collapse expanded={showOthers || expandAll}>
                  <Stack gap="sm" mt="xs">
                    {data.otherTasks.map((task) => (
                      <ReviewTaskCard key={task.id} task={task} severalDays={severalDays} />
                    ))}
                  </Stack>
                </Collapse>
              </div>
            )}
          </Stack>
        )}
      </Stack>

      <SummaryModal
        opened={summaryOpen}
        onClose={() => setSummaryOpen(false)}
        title={label}
        entries={data?.totals.entries ?? 0}
        notes={data?.totals.notes ?? 0}
        summary={summary.data}
        loading={summary.isPending}
        error={summary.error}
        onRetry={() => summary.mutate(range)}
      />
    </ExpandAllContext.Provider>
  );
}

/** One number of the review, in big type with what it counts. */
function Tile({ value, label, note }: { value: string; label: string; note?: string }) {
  return (
    <Card withBorder padding="sm">
      <Text fz={26} fw={600} lh={1.15}>
        {value}
      </Text>
      <Text size="sm" c="dimmed">
        {label}
      </Text>
      {note && (
        <Text size="xs" c="dimmed">
          {note}
        </Text>
      )}
    </Card>
  );
}
