import { Button, Group, Stack, Text } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconBell } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { ALERT_POP_UP_WITHIN_MS, type Notification } from "@workhub/shared";
import dayjs from "dayjs";
import { useEffect } from "react";
import { claimPopUp, notificationsQuery, useMarkRead } from "../api/notifications";
import { tasksQuery, useUpdateTask } from "../api/tasks";
import { useOpenTask } from "../components/tasks/useOpenTask";
import { notificationTitle, todayDate } from "../lib/format";
import { useNow } from "../lib/useNow";

/** How often the watcher asks the API for new alerts, so an alert comes at most this late. */
const CHECK_EVERY_MS = 15_000;
/** How often it asks for tasks again, for the count in the tab title. */
const REFRESH_EVERY_MS = 60_000;

/** The unread alerts: what the watcher checks for new pop-ups. The bell reads its count too. */
export const UNREAD_ALERTS = { kind: "alert", unread: "true", limit: 20 } as const;

/** The id of an alert's pop-up, so acting on the alert in the bell's list can close it. */
export const popUpId = (notification: Notification) => `notification-${notification.id}`;

/**
 * Alerts this tab already handled (popped up, or found to be too old), so it asks the API about
 * each one only once. It's kept outside React because it isn't something to draw.
 */
const handled = new Set<number>();

// Before 0.4.0 the browser remembered shown alerts itself. The API does that now.
try {
  localStorage.removeItem("workhub.notifiedAlerts");
} catch {
  // Storage is blocked: there's nothing to clean up.
}

const BASE_TITLE = document.title;

/**
 * Runs on every page while the app is open, and draws nothing itself:
 * - every few seconds it asks the API for alerts whose time came, and pops up the new ones. The
 *   API records each alert once and lets only one tab pop it up, so reloading the page or
 *   opening a second tab doesn't show it again;
 * - it puts the number of tasks that need you today in the tab title, e.g. "(3) Work Hub",
 *   so a pinned tab shows it at a glance. Those are open tasks due today or earlier, and
 *   open tasks whose alert has passed.
 * Browsers slow down timers in background tabs, so there an alert can come up to a minute late.
 */
export function AlertWatcher() {
  const now = useNow(CHECK_EVERY_MS);
  const refresh = { refetchInterval: REFRESH_EVERY_MS, refetchIntervalInBackground: true };
  const alerts = useQuery({
    ...notificationsQuery(UNREAD_ALERTS),
    refetchInterval: CHECK_EVERY_MS,
    refetchIntervalInBackground: true,
  });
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
  const { mutate: markRead } = useMarkRead();

  // Pop up each new alert once. One that came long ago, e.g. overnight while the computer was
  // off, waits in the bell's list instead.
  useEffect(() => {
    for (const alert of alerts.data?.items ?? []) {
      if (alert.poppedUpAt || handled.has(alert.id)) continue;
      handled.add(alert.id);
      if (Date.now() - new Date(alert.createdAt).getTime() > ALERT_POP_UP_WITHIN_MS) continue;
      claimPopUp(alert.id)
        .then((mine) => {
          if (!mine) return;
          showAlert(alert, {
            open: () => alert.taskId && openTask(alert.taskId),
            snooze: (minutes) =>
              updateTask({
                id: alert.taskId!,
                remindAt: dayjs().add(minutes, "minute").toISOString(),
              }),
            read: () => markRead({ id: alert.id }),
          });
        })
        // The API couldn't be reached: try again on the next check.
        .catch(() => handled.delete(alert.id));
    }
  }, [alerts.data, openTask, updateTask, markRead]);

  const passed = (withAlerts.data?.items ?? []).filter(
    (task) => task.remindAt !== null && new Date(task.remindAt) <= now,
  );
  const needYou = new Set([...(dueToday.data?.items ?? []), ...passed].map((task) => task.id)).size;
  useEffect(() => {
    document.title = needYou > 0 ? `(${needYou}) ${BASE_TITLE}` : BASE_TITLE;
  }, [needYou]);

  return null;
}

interface AlertActions {
  open: () => void;
  snooze: (minutes: number) => void;
  /** Closing the pop-up, by acting on it or with its X, marks the alert as read. */
  read: () => void;
}

function showAlert(alert: Notification, actions: AlertActions) {
  const id = popUpId(alert);
  const then = (action: () => void) => () => {
    action();
    notifications.hide(id);
  };

  // Inside the app: a message that stays until you act on it or close it.
  notifications.show({
    id,
    color: "blue",
    icon: <IconBell size={18} />,
    title: notificationTitle(alert),
    autoClose: false,
    onClose: actions.read,
    message: (
      <Stack gap={6}>
        {alert.message && (
          <Text size="xs" c="dimmed">
            {alert.message}
          </Text>
        )}
        <Group gap={6}>
          <Button size="compact-xs" onClick={then(actions.open)}>
            Open
          </Button>
          {alert.canSnooze && (
            <>
              <Button size="compact-xs" variant="default" onClick={then(() => actions.snooze(10))}>
                In 10 min
              </Button>
              <Button size="compact-xs" variant="default" onClick={then(() => actions.snooze(60))}>
                In 1 hour
              </Button>
            </>
          )}
        </Group>
      </Stack>
    ),
  });

  // On the computer too, if you allowed notifications (Settings): this one shows even when the
  // tab is hidden behind other windows. Clicking it brings the app forward with the task open.
  if ("Notification" in window && Notification.permission === "granted") {
    const notification = new Notification(notificationTitle(alert), {
      body: alert.message || "Alert from Work Hub",
      tag: `workhub-alert-${alert.id}`,
    });
    notification.onclick = () => {
      window.focus();
      then(actions.open)();
      notification.close();
    };
  }
}
