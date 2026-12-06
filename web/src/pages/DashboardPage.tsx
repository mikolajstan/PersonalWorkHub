import {
  Alert,
  Grid,
  Group,
  SegmentedControl,
  SimpleGrid,
  Skeleton,
  Stack,
  Title,
} from "@mantine/core";
import { IconAlertTriangle } from "@tabler/icons-react";
import { useSearchParams } from "react-router";
import { useDashboard } from "../api/dashboard";
import { DurationsCard } from "../components/dashboard/DurationsCard";
import { FinishedPerWeekCard } from "../components/dashboard/FinishedPerWeekCard";
import { OpenPerClientCard } from "../components/dashboard/OpenPerClientCard";
import { StatTile } from "../components/dashboard/StatTile";
import { StuckTasksCard } from "../components/dashboard/StuckTasksCard";

/** The periods the charts can cover, in weeks. */
const PERIODS = [
  { value: "4", label: "4 weeks" },
  { value: "12", label: "12 weeks" },
  { value: "26", label: "6 months" },
  { value: "52", label: "1 year" },
];
const DEFAULT_WEEKS = "12";

export function DashboardPage() {
  // The period is kept in the address (/dashboard?weeks=26), like the view on the Tasks page,
  // so a reload or a bookmark keeps it.
  const [params, setParams] = useSearchParams();
  const weeks = PERIODS.find((p) => p.value === params.get("weeks"))?.value ?? DEFAULT_WEEKS;
  const setWeeks = (value: string) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value === DEFAULT_WEEKS) next.delete("weeks");
        else next.set("weeks", value);
        return next;
      },
      { replace: true },
    );

  const dashboard = useDashboard(Number(weeks));
  const data = dashboard.data;

  if (dashboard.isError) {
    return (
      <Stack gap="lg">
        <Title order={2}>Dashboard</Title>
        <Alert color="red" title="Couldn't load the dashboard">
          {dashboard.error.message}
        </Alert>
      </Stack>
    );
  }

  return (
    <Stack gap="lg">
      <Title order={2}>Dashboard</Title>

      {/* Right now: these numbers don't depend on the period below. */}
      {data ? (
        <SimpleGrid cols={{ base: 2, md: 4 }} spacing="md">
          <StatTile
            label="Open"
            value={data.summary.open}
            to="/tasks"
            note={
              data.summary.openSubtasks > 0
                ? `Including ${plural(data.summary.openSubtasks, "subtask")}`
                : "No open subtasks"
            }
          />
          <StatTile
            label="Due today"
            value={data.summary.dueToday}
            to="/tasks?view=today"
            note={
              data.summary.overdue > 0 ? (
                <Group gap={4} wrap="nowrap" c="red">
                  <IconAlertTriangle size={14} />
                  Including {data.summary.overdue} overdue
                </Group>
              ) : (
                "Nothing overdue"
              )
            }
          />
          <StatTile
            label="Stuck"
            value={data.summary.stuck}
            to="/tasks?view=stuck"
            note={`No change for ${data.stuckAfterDays}+ days`}
          />
          <StatTile
            label="Done this week"
            value={data.summary.doneThisWeek}
            to="/tasks?view=closed"
            note="Since Monday"
          />
        </SimpleGrid>
      ) : (
        <SimpleGrid cols={{ base: 2, md: 4 }} spacing="md">
          {[1, 2, 3, 4].map((n) => (
            <Skeleton key={n} h={104} radius="md" />
          ))}
        </SimpleGrid>
      )}

      {data ? (
        <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
          <OpenPerClientCard clients={data.openPerClient} groups={data.groups} />
          <StuckTasksCard
            tasks={data.stuckTasks}
            total={data.summary.stuck}
            stuckAfterDays={data.stuckAfterDays}
          />
        </SimpleGrid>
      ) : (
        <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
          <Skeleton h={280} radius="md" />
          <Skeleton h={280} radius="md" />
        </SimpleGrid>
      )}

      {/* Over time: the period picker sits above everything it changes. */}
      <Group gap="sm" mt="md">
        <Title order={3}>Over the last</Title>
        <SegmentedControl value={weeks} onChange={setWeeks} data={PERIODS} />
      </Group>
      {data ? (
        // While another period loads, the old charts stay, dimmed, instead of jumping around.
        <Grid
          gap="md"
          style={{ opacity: dashboard.isPlaceholderData ? 0.6 : 1, transition: "opacity 150ms" }}
        >
          <Grid.Col span={{ base: 12, lg: 8 }}>
            <FinishedPerWeekCard weeks={data.finishedPerWeek} groups={data.groups} />
          </Grid.Col>
          <Grid.Col span={{ base: 12, lg: 4 }}>
            <DurationsCard durations={data.durations} />
          </Grid.Col>
        </Grid>
      ) : (
        <Skeleton h={300} radius="md" />
      )}
    </Stack>
  );
}

/** "1 subtask", "3 subtasks". */
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
