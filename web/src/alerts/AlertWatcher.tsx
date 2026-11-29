import { Button, Group, Stack, Text } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconBell } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import type { Task } from "@workhub/shared";
import dayjs from "dayjs";
import { useEffect } from "react";
import { tasksQuery, useUpdateTask } from "../api/tasks";
import { useOpenTask } from "../components/tasks/useOpenTask";
import { todayDate } from "../lib/format";
import { useNow } from "../lib/useNow";
import { alreadyNotified, rememberNotified } from "./notified";

/** How often the watcher looks at the clock, so an alert comes at most this late. */
const CHECK_EVERY_MS = 20_000;
/** How often it asks the API again, to catch tasks that another tool created or changed. */
const REFRESH_EVERY_MS = 60_000;
/**
 * An alert that passed longer ago than this, e.g. overnight while the app was closed, doesn't
 * pop up when you open the app. It still counts in the tab title until the task is done.
 */
const MISSED_AFTER_MS = 12 * 60 * 60 * 1000;

const BASE_TITLE = document.title;

/**
 * Runs on every page while the app is open, and draws nothing itself:
 * - when a task's alert time comes, it shows a notification;
 * - it puts the number of tasks that need you today in the tab title, e.g. "(3) Work Hub",
 *   so a pinned tab shows it at a glance. Those are open tasks due today or earlier, and
 *   open tasks whose alert has passed.
 * Browsers slow down timers in background tabs, so there an alert can come up to a minute late.
 */
export function AlertWatcher() {
  const now = useNow(CHECK_EVERY_MS);
  const refresh = { refetchInterval: REFRESH_EVERY_MS, refetchIntervalInBackground: true };
  const withAlerts = useQuery({
    ...tasksQuery({ view: "open", hasAlert: "true", includeSubtasks: "true", sort: "alert" }),
    ...refresh,
  });
  const dueToday = useQuery({
    ...tasksQuery({ view: "today", includeSubtasks: "true", today: todayDate() }),
    ...refresh,
  });
  const { openTask } = useOpenTask();
  const { mutate: updateTask } = useUpdateTask();

  const passed = (withAlerts.data?.items ?? []).filter(
    (task) => task.remindAt !== null && new Date(task.remindAt) <= now,
  );

  // Show each passed alert once. This runs after every render, which happens when the clock
  // ticks or the tasks reload; alerts already shown are skipped.
  useEffect(() => {
    for (const task of passed) {
      if (alreadyNotified(task)) continue;
      rememberNotified(task);
      if (now.getTime() - new Date(task.remindAt!).getTime() > MISSED_AFTER_MS) continue;
      showAlert(task, {
        open: () => openTask(task.id),
        snooze: (minutes) =>
          updateTask({ id: task.id, remindAt: dayjs().add(minutes, "minute").toISOString() }),
      });
    }
  });

  const needYou = new Set([...(dueToday.data?.items ?? []), ...passed].map((task) => task.id)).size;
  useEffect(() => {
    document.title = needYou > 0 ? `(${needYou}) ${BASE_TITLE}` : BASE_TITLE;
  }, [needYou]);

  return null;
}

interface AlertActions {
  open: () => void;
  snooze: (minutes: number) => void;
}

function showAlert(task: Task, actions: AlertActions) {
  const id = `alert-${task.id}`;
  const where = [task.clientName, task.projectName].filter(Boolean).join(" · ");
  const then = (action: () => void) => () => {
    action();
    notifications.hide(id);
  };

  // Inside the app: a message that stays until you act on it or close it.
  notifications.show({
    id,
    color: "blue",
    icon: <IconBell size={18} />,
    title: task.title,
    autoClose: false,
    message: (
      <Stack gap={6}>
        {where && (
          <Text size="xs" c="dimmed">
            {where}
          </Text>
        )}
        <Group gap={6}>
          <Button size="compact-xs" onClick={then(actions.open)}>
            Open
          </Button>
          <Button size="compact-xs" variant="default" onClick={then(() => actions.snooze(10))}>
            In 10 min
          </Button>
          <Button size="compact-xs" variant="default" onClick={then(() => actions.snooze(60))}>
            In 1 hour
          </Button>
        </Group>
      </Stack>
    ),
  });

  // On the computer too, if you allowed notifications (Settings): this one shows even when the
  // tab is hidden behind other windows. Clicking it brings the app forward with the task open.
  if ("Notification" in window && Notification.permission === "granted") {
    const notification = new Notification(task.title, {
      body: where || "Alert from Work Hub",
      // Two open tabs show the same alert once, because the second replaces the first.
      tag: `workhub-alert-${task.id}`,
    });
    notification.onclick = () => {
      window.focus();
      then(actions.open)();
      notification.close();
    };
  }
}
