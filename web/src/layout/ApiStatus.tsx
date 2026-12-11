import { Badge, Group, Tooltip } from "@mantine/core";
import { useHealth } from "../api/health";

/**
 * Small badge in the top bar showing whether the web app can reach the API, and a second one when
 * the server has the dev database open, so it's never mistaken for the real data. A third says
 * when the server runs another version than this page: after an update, `npm start` builds the
 * page anew, but a server that is still running keeps its old code, and quietly ignores what it
 * doesn't know yet (#77).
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
  const stale = health.data.version !== __APP_VERSION__;
  return (
    <Group gap="xs" wrap="nowrap">
      {stale && (
        <Tooltip
          multiline
          w={300}
          label={`This page is version ${__APP_VERSION__}, but the server still runs ${health.data.version}, so some changes may not be saved. Restart the server (stop it, then npm start), then reload the page.`}
        >
          <Badge color="red" variant="filled">
            Restart the server
          </Badge>
        </Tooltip>
      )}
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
