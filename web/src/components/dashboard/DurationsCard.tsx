import { Group, Text } from "@mantine/core";
import type { Dashboard } from "@workhub/shared";
import { BarList } from "./BarList";
import { useChartColors } from "./chartColors";
import { DashboardCard } from "./DashboardCard";

/** "Under an hour", "5 hours", "1 day", "2.3 days" */
function formatDays(days: number): string {
  const hours = Math.round(days * 24);
  if (hours === 0) return "Under an hour";
  if (days < 1) return hours === 1 ? "1 hour" : `${hours} hours`;
  return days === 1 ? "1 day" : `${days} days`;
}

/** How long tasks finished in the period took, from their first move to In progress to Done. */
export function DurationsCard({ durations }: { durations: Dashboard["durations"] }) {
  const colors = useChartColors();
  const { started, notStarted, medianDays, buckets } = durations;

  return (
    <DashboardCard
      title="Time to finish"
      description="From the first move to In progress until Done, for tasks finished in these weeks."
    >
      {started === 0 || medianDays === null ? (
        <Text size="sm" c="dimmed">
          No task finished in these weeks had been In progress, so there is no time to show yet.
        </Text>
      ) : (
        <>
          <Group gap={8} align="baseline" mb="sm">
            <Text fz={28} fw={600} lh={1.1}>
              {formatDays(medianDays)}
            </Text>
            <Text size="sm" c="dimmed">
              median: half of the {started} tasks took less
            </Text>
          </Group>
          {/* The ranges keep their natural order, shortest first, rather than most first. */}
          <BarList
            items={buckets.map((bucket) => {
              const share = Math.round((bucket.count / started) * 100);
              const tasks = bucket.count === 1 ? "task" : "tasks";
              return {
                key: bucket.label,
                label: bucket.label,
                value: bucket.count,
                color: colors.accent,
                details: `${bucket.count} ${tasks} (${share}%) took ${bucket.label.toLowerCase()}`,
                description: `${bucket.label}: ${bucket.count} ${tasks}, ${share}%`,
              };
            })}
          />
        </>
      )}
      {notStarted > 0 && (
        <Text size="xs" c="dimmed" mt="sm">
          {notStarted === 1 ? "1 more task" : `${notStarted} more tasks`} went straight to Done
          without being In progress, so they have no start time and aren't counted here.
        </Text>
      )}
    </DashboardCard>
  );
}
