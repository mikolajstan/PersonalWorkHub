import { Box, Group, ScrollArea, Stack, Table, Text } from "@mantine/core";
import type { DashboardGroup, DashboardWeek } from "@workhub/shared";
import dayjs from "dayjs";
import { useRef, useState, type KeyboardEvent } from "react";
import { ChartTooltip } from "./ChartTooltip";
import { useChartColors } from "./chartColors";
import classes from "./dashboard.module.css";
import { DashboardCard } from "./DashboardCard";
import { Legend } from "./Legend";
import { niceTicks } from "./ticks";

const PLOT_HEIGHT = 220; // px from the zero line to the top line
const HEADROOM = 20; // px above the top line, for the number printed on the tallest bar
const AXIS_WIDTH = 28; // px left of the bars, for the axis numbers
const MAX_DATE_LABELS = 6; // dates under the bars, so they never run into each other on a phone

/** A group as a series of the chart: its bars' colour, and its total over the period. */
interface Series extends DashboardGroup {
  fill: string;
  total: number;
}

/** One week: each series' count that week (in the series' order), and the week's total. */
interface WeekRow {
  weekStart: string;
  parts: { series: Series; count: number }[];
  total: number;
}

const sum = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0);

/** "30 Nov – 6 Dec" */
const weekRange = (weekStart: string) =>
  `${dayjs(weekStart).format("D MMM")} – ${dayjs(weekStart).add(6, "day").format("D MMM")}`;

interface FinishedPerWeekCardProps {
  weeks: DashboardWeek[];
  groups: DashboardGroup[];
}

/** How many tasks were finished each week, as bars split by group. */
export function FinishedPerWeekCard({ weeks, groups }: FinishedPerWeekCardProps) {
  const colors = useChartColors();

  // The API leaves out groups with nothing finished in a week, so a missing group counts 0.
  const countOf = (week: DashboardWeek, groupId: number | null) =>
    week.done.find((done) => done.groupId === groupId)?.count ?? 0;

  // Only groups with finished tasks in the period get into the chart, the legend and the table.
  const series: Series[] = groups
    .map((group) => ({
      ...group,
      // The colour follows the group, so it's the same on every chart and doesn't change when
      // another group has nothing to show.
      fill: group.id === null ? colors.noGroup : colors.series(group.color),
      total: sum(weeks.map((week) => countOf(week, group.id))),
    }))
    .filter((s) => s.total > 0);
  const rows: WeekRow[] = weeks.map((week) => {
    const parts = series.map((s) => ({ series: s, count: countOf(week, s.id) }));
    return { weekStart: week.weekStart, parts, total: sum(parts.map((part) => part.count)) };
  });

  return (
    <DashboardCard
      title="Finished per week"
      description="Tasks and subtasks moved to Done, by group. Cancelled tasks don't count."
      legend={
        series.length > 0 && (
          <Legend
            items={series.map((s) => ({
              key: s.id ?? "none",
              label: s.name,
              color: s.fill,
              value: s.total,
            }))}
          />
        )
      }
      table={series.length > 0 && <WeeksTable rows={rows} series={series} />}
    >
      {series.length > 0 ? (
        <WeeksChart rows={rows} series={series} />
      ) : (
        <Text size="sm" c="dimmed">
          Nothing was moved to Done in these weeks.
        </Text>
      )}
    </DashboardCard>
  );
}

/**
 * The chart, drawn with plain boxes: one column per week, each a stack of coloured parts, one
 * per group, from the bottom in the groups' order. Heights are in pixels, worked out from the
 * value scale, so a bar of 10 is exactly twice as tall as a bar of 5.
 */
function WeeksChart({ rows, series }: { rows: WeekRow[]; series: Series[] }) {
  const colors = useChartColors();
  const ticks = niceTicks(Math.max(...rows.map((row) => row.total)));
  const top = ticks.at(-1) ?? 1;
  const px = (count: number) => (count / top) * PLOT_HEIGHT;

  // The newest week, and the busiest one, get their number printed on top. The rest are on the
  // axis, in the tooltips and in the table.
  const newest = rows.length - 1;
  const busiest = rows.findIndex((row) => row.total === Math.max(...rows.map((r) => r.total)));
  const labelEvery = Math.ceil(rows.length / MAX_DATE_LABELS);

  // The keyboard moves between weeks with the arrow keys, so the chart is one stop for Tab
  // instead of one per week ("roving tabindex"). This is the week Tab lands on.
  const [focusIndex, setFocusIndex] = useState(newest);
  const tabStop = Math.min(focusIndex, newest);
  const columns = useRef<(HTMLDivElement | null)[]>([]);
  // A touch screen has no hover, so a tap shows a week's numbers until you tap somewhere else.
  const [tapped, setTapped] = useState<number | null>(null);

  function onKeyDown(event: KeyboardEvent, index: number) {
    const keys: Record<string, number> = {
      ArrowLeft: index - 1,
      ArrowRight: index + 1,
      Home: 0,
      End: newest,
    };
    const target = keys[event.key];
    if (target === undefined) return;
    event.preventDefault();
    const next = Math.max(0, Math.min(newest, target));
    setFocusIndex(next);
    columns.current[next]?.focus();
  }

  return (
    <Box
      role="group"
      aria-label="Tasks finished per week. Use the arrow keys to move between weeks."
    >
      <Box pos="relative" h={HEADROOM + PLOT_HEIGHT} ml={AXIS_WIDTH} mr={12}>
        {/* The value lines and their numbers. The zero line is a bit darker: the bars stand on it. */}
        {ticks.map((tick) => (
          <Box
            key={tick}
            pos="absolute"
            left={0}
            right={0}
            bottom={px(tick)}
            style={{ borderTop: `1px solid ${tick === 0 ? colors.baseline : colors.grid}` }}
          >
            <Text
              size="xs"
              c="dimmed"
              lh={1}
              pos="absolute"
              right="100%"
              pr={6}
              style={{ top: 0, transform: "translateY(-50%)", fontVariantNumeric: "tabular-nums" }}
            >
              {tick}
            </Text>
          </Box>
        ))}

        <Box pos="absolute" inset={0} display="flex">
          {rows.map((row, index) => (
            <ChartTooltip
              key={row.weekStart}
              label={<WeekDetails row={row} isNewest={index === newest} />}
              opened={tapped === index ? true : undefined}
            >
              {/* The whole column is the target for the pointer, not only the thin bar. */}
              <Box
                ref={(element: HTMLDivElement | null) => {
                  columns.current[index] = element;
                }}
                tabIndex={index === tabStop ? 0 : -1}
                role="img"
                aria-label={describeWeek(row)}
                onFocus={() => setFocusIndex(index)}
                onPointerUp={(event) => event.pointerType !== "mouse" && setTapped(index)}
                onBlur={() => setTapped((current) => (current === index ? null : current))}
                onKeyDown={(event) => onKeyDown(event, index)}
                className={`${classes.target} mantine-focus-auto`}
                style={{
                  flex: 1,
                  minWidth: 0,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "flex-end",
                  alignItems: "center",
                }}
              >
                {row.total > 0 && (index === newest || index === busiest) && (
                  <Text size="xs" fw={600} lh={1} mb={4}>
                    {row.total}
                  </Text>
                )}
                <Box
                  h={px(row.total)}
                  style={{
                    // At most 24 px wide, narrower when many weeks share the space.
                    width: "min(24px, 70%)",
                    display: "flex",
                    // The first group at the bottom, next to the zero line.
                    flexDirection: "column-reverse",
                    // Only the top of the bar is rounded; it stands square on the zero line.
                    borderRadius: "4px 4px 0 0",
                    overflow: "hidden",
                  }}
                >
                  {row.parts.map(({ series: s, count }, index) =>
                    count === 0 ? null : (
                      <Box
                        key={s.id ?? "none"}
                        h={px(count)}
                        bg={s.fill}
                        style={{
                          flexShrink: 0,
                          boxSizing: "border-box",
                          // A 2 px gap in the card's colour between the parts, so neighbouring
                          // colours stay apart. The bottom part has nothing below it.
                          borderBottom: row.parts.slice(0, index).some((below) => below.count > 0)
                            ? `2px solid ${colors.surface}`
                            : undefined,
                        }}
                      />
                    ),
                  )}
                </Box>
              </Box>
            </ChartTooltip>
          ))}
        </Box>
      </Box>

      {/* Dates under the bars: every few weeks, always including the newest. */}
      <Box display="flex" ml={AXIS_WIDTH} mr={12} mt={6} aria-hidden>
        {rows.map((row, index) => (
          <Box
            key={row.weekStart}
            style={{ flex: 1, minWidth: 0, display: "flex", justifyContent: "center" }}
          >
            {(newest - index) % labelEvery === 0 && (
              <Text size="xs" c="dimmed" style={{ whiteSpace: "nowrap", flexShrink: 0 }}>
                {dayjs(row.weekStart).format("D MMM")}
              </Text>
            )}
          </Box>
        ))}
      </Box>
    </Box>
  );
}

/** What the tooltip shows for a week: every group's count, then the total. */
function WeekDetails({ row, isNewest }: { row: WeekRow; isNewest: boolean }) {
  return (
    <Stack gap={4}>
      <Text size="xs" c="dimmed">
        {isNewest ? `This week so far (${weekRange(row.weekStart)})` : weekRange(row.weekStart)}
      </Text>
      {row.parts.map(({ series: s, count }) => (
        <Group key={s.id ?? "none"} gap={8} wrap="nowrap">
          {/* A short line of the group's colour; the numbers stay in the text colour. */}
          <Box w={12} h={3} bg={s.fill} style={{ borderRadius: 2, flexShrink: 0 }} />
          <Text size="sm" fw={600} miw={18} style={{ fontVariantNumeric: "tabular-nums" }}>
            {count}
          </Text>
          <Text size="sm" c="dimmed">
            {s.name}
          </Text>
        </Group>
      ))}
      {row.parts.length > 1 && (
        <Text size="sm">
          <b>{row.total}</b> in all
        </Text>
      )}
    </Stack>
  );
}

/** What a screen reader says for a week, e.g. "30 Nov – 6 Dec: 5 finished. Netivo 3, ...". */
function describeWeek(row: WeekRow): string {
  const parts = row.parts.map((part) => `${part.series.name} ${part.count}`).join(", ");
  return `${weekRange(row.weekStart)}: ${row.total} finished. ${parts}.`;
}

/** The same numbers as the chart, newest week first. */
function WeeksTable({ rows, series }: { rows: WeekRow[]; series: Series[] }) {
  return (
    <ScrollArea.Autosize mah={360}>
      <Table.ScrollContainer minWidth={160 + series.length * 96}>
        <Table striped fz="sm" style={{ fontVariantNumeric: "tabular-nums" }}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Week</Table.Th>
              {series.map((s) => (
                <Table.Th key={s.id ?? "none"} ta="right">
                  {s.name}
                </Table.Th>
              ))}
              <Table.Th ta="right">Total</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.toReversed().map((row) => (
              <Table.Tr key={row.weekStart}>
                <Table.Td>{weekRange(row.weekStart)}</Table.Td>
                {row.parts.map((part) => (
                  <Table.Td key={part.series.id ?? "none"} ta="right">
                    {part.count}
                  </Table.Td>
                ))}
                <Table.Td ta="right" fw={600}>
                  {row.total}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
    </ScrollArea.Autosize>
  );
}
