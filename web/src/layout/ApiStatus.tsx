import { Badge, Tooltip } from "@mantine/core";
import { useHealth } from "../api/health";

/** Small badge in the top bar showing whether the web app can reach the API. */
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

  return (
    <Tooltip label={`Connected to API version ${health.data.version}`}>
      <Badge color="green" variant="light">
        API connected
      </Badge>
    </Tooltip>
  );
}
