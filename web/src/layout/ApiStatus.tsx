import { Badge, Box, Group, Stack, Text, Tooltip } from "@mantine/core";
import { IconWorld } from "@tabler/icons-react";
import { useHealth } from "../api/health";
import classes from "./ApiStatus.module.css";

interface Status {
  /** A Mantine colour for the dot. */
  color: string;
  /** The words the badge used to show. */
  label: string;
  /** More about it, in the box that shows on hover. */
  description?: string;
  /** The globe turns while the app waits for the server's first answer. */
  turning?: boolean;
}

const DEV_DESCRIPTION =
  "npm run dev works on a copy of your data (data/workhub-dev.sqlite), so changes here don't touch the live database. npm run db:copy-live refreshes the copy.";

/**
 * Whether the web app can reach the API, as a globe in the top bar with a coloured dot (it used to
 * be a badge that took room all day). Hovering it shows what the dot means, with the error when
 * the server can't be reached.
 *
 * The dot shows the most important of: can't reach the API (red), the server runs another version
 * than this page (red: after an update, a server still running keeps its old code and quietly
 * ignores what it doesn't know yet, #77), or connected (green). On the dev database a small DEV
 * badge sits beside it, so the copy is never mistaken for the real data, without making the
 * connection look broken.
 */
export function ApiStatus() {
  const health = useHealth();
  const status = currentStatus(health);
  const dev = health.data?.database === "dev";

  const globe = (
    <Tooltip
      multiline
      w={280}
      withArrow
      label={
        <Stack gap={2}>
          <Text size="sm" fw={600}>
            {status.label}
          </Text>
          {status.description && <Text size="xs">{status.description}</Text>}
        </Stack>
      }
    >
      <Box
        className={classes.globe}
        role="status"
        aria-label={status.label}
        data-turning={status.turning || undefined}
      >
        <IconWorld size={20} stroke={1.6} className={classes.icon} />
        <span
          className={classes.dot}
          style={{ background: `var(--mantine-color-${status.color}-filled)` }}
        />
      </Box>
    </Tooltip>
  );
  if (!dev) return globe;
  return (
    <Group gap={4} wrap="nowrap">
      <Tooltip multiline w={280} withArrow label={DEV_DESCRIPTION}>
        <Badge size="sm" color="orange" variant="filled" radius="sm">
          Dev
        </Badge>
      </Tooltip>
      {globe}
    </Group>
  );
}

function currentStatus(health: ReturnType<typeof useHealth>): Status {
  if (health.isError) {
    return {
      color: "red",
      label: "API offline",
      description: `Can't reach the API: ${health.error.message}. Is the server running?`,
    };
  }
  if (health.isPending) {
    return { color: "gray", label: "Connecting…", turning: true };
  }
  if (health.data.version !== __APP_VERSION__) {
    return {
      color: "red",
      label: "Restart the server",
      description: `This page is version ${__APP_VERSION__}, but the server still runs ${health.data.version}, so some changes may not be saved. Restart the server (stop it, then npm start), then reload the page.`,
    };
  }
  return {
    color: "green",
    label: "API connected",
    description:
      health.data.database === "dev"
        ? `Connected to API version ${health.data.version}, on the dev data. ${DEV_DESCRIPTION}`
        : `Connected to API version ${health.data.version}.`,
  };
}
