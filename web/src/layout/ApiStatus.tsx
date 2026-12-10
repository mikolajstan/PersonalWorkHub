import { Badge, Group, Tooltip } from "@mantine/core";
import { useHealth } from "../api/health";

/**
 * Small badge in the top bar showing whether the web app can reach the API, and a second one when
 * the server has the dev database open, so it's never mistaken for the real data.
 */
export function ApiStatus() {
  const health = useHealth();

  if (health.isPending) {
    return (
      <Badge color="gray" variant="light">
        Connecting…
      </Badge>
    );
  }

  if (health.isError) {
    return (
      <Tooltip label={`Can't reach the API: ${health.error.message}. Is the server running?`}>
        <Badge color="red" variant="light">
          API offline
        </Badge>
      </Tooltip>
    );
  }

  const dev = health.data.database === "dev";
  return (
    <Group gap="xs" wrap="nowrap">
      <Tooltip label={`Connected to API version ${health.data.version}`}>
        {/* On a phone there's only room for one badge: Dev data says it's connected too. */}
        <Badge color="green" variant="light" visibleFrom={dev ? "sm" : undefined}>
          API connected
        </Badge>
      </Tooltip>
      {dev && (
        <Tooltip
          multiline
          w={260}
          label="npm run dev works on a copy of your data (data/workhub-dev.sqlite), so changes here don't touch the live database. npm run db:copy-live refreshes the copy."
        >
          <Badge color="yellow" variant="filled">
            Dev data
          </Badge>
        </Tooltip>
      )}
    </Group>
  );
}
