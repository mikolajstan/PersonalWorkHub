import { Group, Text } from "@mantine/core";
import { formatDuration, type Dashboard } from "@workhub/shared";
import { BarList } from "./BarList";
import { useChartColors } from "./chartColors";
import { DashboardCard } from "./DashboardCard";

/** The time tracked on the tasks finished in the period (#90), from their time entries. */
export function DurationsCard({ durations }: { durations: Dashboard["durations"] }) {
  const colors = useChartColors();
  const { tracked, notTracked, medianSeconds, buckets } = durations;

  return (
    <DashboardCard
      title="Time spent"
      description="The time tracked on each task finished in these weeks. A subtask's time counts for the subtask."
    >
      {tracked === 0 || medianSeconds === null ? (
        <Text size="sm" c="dimmed">
          No task finished in these weeks has time tracked on it, so there is no time to show yet.
        </Text>
      ) : (
        <>
          <Group gap={8} align="baseline" mb="sm">
            <Text fz={28} fw={600} lh={1.1}>
              {formatDuration(medianSeconds)}
            </Text>
            <Text size="sm" c="dimmed">
              {tracked === 1
                ? "on the only task with time tracked"
                : `median: half of the ${tracked} tasks took less`}
            </Text>
          </Group>
          {/* The ranges keep their natural order, shortest first, rather than most first. */}
          <BarList
            items={buckets.map((bucket) => {
              const share = Math.round((bucket.count / tracked) * 100);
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
      {notTracked > 0 && (
        <Text size="xs" c="dimmed" mt="sm">
          {notTracked === 1 ? "1 more task was" : `${notTracked} more tasks were`} finished with no
          time tracked, so {notTracked === 1 ? "it isn't" : "they aren't"} counted here.
        </Text>
      )}
    </DashboardCard>
  );
}
