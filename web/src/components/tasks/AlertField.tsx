import { Anchor, Button, Group, Stack, Text } from "@mantine/core";
import { DateTimePicker } from "@mantine/dates";
import { IconBell } from "@tabler/icons-react";
import { CLOSED_TASK_STATUSES, type Task } from "@workhub/shared";
import dayjs from "dayjs";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { useNotificationPermission } from "../../alerts/useNotificationPermission";
import { useNow } from "../../lib/useNow";

/** A task's alert time, with what to expect from it, and snooze buttons once it has passed. */
export function AlertField({
  task,
  onChange,
}: {
  task: Task;
  onChange: (remindAt: string | null) => void;
}) {
  const { state } = useNotificationPermission();
  const now = useNow(30_000);
  const passed = task.remindAt !== null && new Date(task.remindAt) <= now;
  const open = !CLOSED_TASK_STATUSES.includes(task.status);
  const snooze = (later: dayjs.Dayjs) => onChange(later.second(0).millisecond(0).toISOString());

  const description: Record<typeof state, ReactNode> = {
    granted: "A notification pops up at this time while the app is open in a browser tab.",
    default: (
      <>
        At this time, a message shows in the app.{" "}
        <Anchor component={Link} to="/settings" size="xs">
          Turn on notifications
        </Anchor>{" "}
        to see it outside the browser too.
      </>
    ),
    denied:
      "At this time, a message shows in the app. This browser blocks notifications from it, so none pop up outside the browser.",
    unsupported: "At this time, a message shows in the app.",
  };

  return (
    <Stack gap={6}>
      <DateTimePicker
        label="Alert"
        description={description[state]}
        placeholder="No alert"
        leftSection={<IconBell size={16} />}
        value={task.remindAt ? dayjs(task.remindAt).format("YYYY-MM-DD HH:mm:ss") : null}
        onChange={(value) => onChange(value ? dayjs(value).toISOString() : null)}
        valueFormat="D MMM YYYY, HH:mm"
        clearable
      />
      {passed && open && (
        <Group gap={6}>
          <Text size="xs" c="dimmed">
            The alert time has passed. Again:
          </Text>
          <Button
            size="compact-xs"
            variant="light"
            onClick={() => snooze(dayjs().add(10, "minute"))}
          >
            in 10 min
          </Button>
          <Button size="compact-xs" variant="light" onClick={() => snooze(dayjs().add(1, "hour"))}>
            in 1 hour
          </Button>
          <Button
            size="compact-xs"
            variant="light"
            onClick={() => snooze(dayjs().add(1, "day").hour(9).minute(0))}
          >
            tomorrow at 9:00
          </Button>
        </Group>
      )}
    </Stack>
  );
}
