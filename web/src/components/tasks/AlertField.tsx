import { Anchor, Button, Group, Stack, Text } from "@mantine/core";
import { DateTimePicker } from "@mantine/dates";
import { IconBell } from "@tabler/icons-react";
import { CLOSED_TASK_STATUSES, type Task } from "@workhub/shared";
import dayjs from "dayjs";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { rememberNotified } from "../../alerts/notified";
import { useNotificationPermission } from "../../alerts/useNotificationPermission";
import { useNow } from "../../lib/useNow";
import { usePickerDraft } from "../../lib/usePickerDraft";

/** The format the picker works in: local time, without a time zone. */
const PICKER_FORMAT = "YYYY-MM-DD HH:mm:ss";

/**
 * Escape in the picker should close only the picker, not the task panel around it. Mantine
 * marks the calendar's buttons with this attribute so the panel ignores their Escape, but not
 * the hour and minute fields, so they get it here.
 */
const KEEP_PANEL_ON_ESCAPE = { "data-mantine-stop-propagation": true };

/**
 * A task's alert time, with what to expect from it, and snooze buttons once it has passed.
 * An empty field opens on the next full hour today. The time is saved when you're done with
 * the picker (see usePickerDraft), not while you type it.
 */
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

  const { pickerProps, submitButtonProps } = usePickerDraft({
    saved: task.remindAt ? dayjs(task.remindAt).format(PICKER_FORMAT) : null,
    suggest: () => dayjs().add(1, "hour").startOf("hour").format(PICKER_FORMAT),
    onSave: (value) => {
      const remindAt = value ? dayjs(value).toISOString() : null;
      // An alert time you set in the past has nothing left to remind you of: mark it as already
      // shown, so it doesn't pop up the moment it's saved.
      if (remindAt && new Date(remindAt) <= new Date()) rememberNotified({ id: task.id, remindAt });
      onChange(remindAt);
    },
  });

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
        valueFormat="D MMM YYYY, HH:mm"
        clearable
        {...pickerProps}
        submitButtonProps={submitButtonProps}
        timePickerProps={{
          hoursInputProps: KEEP_PANEL_ON_ESCAPE,
          minutesInputProps: KEEP_PANEL_ON_ESCAPE,
        }}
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
