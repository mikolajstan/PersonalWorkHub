import {
  ActionIcon,
  Box,
  Button,
  Divider,
  Group,
  Indicator,
  Popover,
  ScrollArea,
  Stack,
  Text,
  ThemeIcon,
  Title,
} from "@mantine/core";
import { notifications as popUps } from "@mantine/notifications";
import { IconAlertTriangle, IconBell, IconTrash } from "@tabler/icons-react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { Notification, NotificationKind } from "@workhub/shared";
import dayjs from "dayjs";
import { useWindowEvent } from "@mantine/hooks";
import { Fragment, useState } from "react";
import { popUpId, UNREAD_ALERTS } from "../alerts/AlertWatcher";
import { notificationsQuery, usePurge, useReadAll, useUndo } from "../api/notifications";
import { useUpdateTask } from "../api/tasks";
import { useOpenTask } from "../components/tasks/useOpenTask";
import { formatDateTime, fromNow, notificationTitle } from "../lib/format";

/** How many notifications the list shows at first, and how many more "Show older" adds. */
const PAGE = 30;

const KIND_ICONS: Record<NotificationKind, { icon: typeof IconBell; color: string }> = {
  alert: { icon: IconBell, color: "blue" },
  deleted: { icon: IconTrash, color: "gray" },
  error: { icon: IconAlertTriangle, color: "red" },
};

/**
 * The bell at the far right of the top bar. Its number counts unread notifications, and
 * clicking it lists them all, newest first: alerts, things that were deleted (with Undo) and
 * changes that didn't work. Closing the list marks what you saw as read.
 */
export function NotificationBell() {
  const [opened, setOpened] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  // The alert watcher keeps this query fresh, and its answer carries the unread count.
  const unread = useQuery(notificationsQuery(UNREAD_ALERTS)).data?.unread ?? 0;
  const list = useQuery({
    ...notificationsQuery({ limit }),
    enabled: opened,
    placeholderData: keepPreviousData,
  });
  const readAll = useReadAll();
  const items = list.data?.items ?? [];

  // Escape closes the list wherever the focus is (Mantine only listens inside the list).
  useWindowEvent("keydown", (event) => {
    if (opened && event.key === "Escape") close();
  });

  function close() {
    setOpened(false);
    setLimit(PAGE);
    // Everything up to the newest one you saw, so one that came in meanwhile stays unread.
    const newest = Math.max(0, ...items.map((item) => item.id));
    if (items.some((item) => !item.readAt)) readAll.mutate(newest);
  }

  return (
    <Popover
      opened={opened}
      onChange={(open) => (open ? setOpened(true) : close())}
      position="bottom-end"
      closeOnEscape={false}
      width={380}
      shadow="md"
      // Below the top bar, and narrower than a phone screen.
      styles={{ dropdown: { maxWidth: "calc(100vw - 2rem)", padding: 0 } }}
    >
      <Popover.Target>
        <Indicator
          label={unread > 99 ? "99+" : unread}
          size={16}
          offset={4}
          disabled={unread === 0}
          color="red"
        >
          <ActionIcon
            variant="default"
            size="lg"
            onClick={() => (opened ? close() : setOpened(true))}
            aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
          >
            <IconBell size={18} />
          </ActionIcon>
        </Indicator>
      </Popover.Target>
      <Popover.Dropdown>
        <Group justify="space-between" px="md" py="sm">
          <Title order={5}>Notifications</Title>
          {list.data && list.data.unread > 0 && (
            <Text size="xs" c="dimmed">
              {list.data.unread} unread
            </Text>
          )}
        </Group>
        <Divider />
        {list.isPending ? (
          <Text size="sm" c="dimmed" p="md">
            Loading…
          </Text>
        ) : items.length === 0 ? (
          <Text size="sm" c="dimmed" p="md">
            Nothing yet. Alerts you set on tasks show up here when their time comes, and so do
            things you delete and changes that didn&apos;t work.
          </Text>
        ) : (
          <ScrollArea.Autosize mah="min(28rem, 70vh)" type="auto">
            {items.map((item, index) => (
              <Fragment key={item.id}>
                {index > 0 && <Divider />}
                <NotificationItem notification={item} onOpen={close} />
              </Fragment>
            ))}
            {list.data && list.data.total > items.length && (
              <Group justify="center" p="xs">
                <Button
                  variant="subtle"
                  size="compact-sm"
                  loading={list.isFetching}
                  onClick={() => setLimit((current) => current + PAGE)}
                >
                  Show older
                </Button>
              </Group>
            )}
          </ScrollArea.Autosize>
        )}
      </Popover.Dropdown>
    </Popover>
  );
}

function NotificationItem({
  notification,
  onOpen,
}: {
  notification: Notification;
  onOpen: () => void;
}) {
  const { openTask } = useOpenTask();
  const updateTask = useUpdateTask();
  const undo = useUndo();
  const { icon: Icon, color } = KIND_ICONS[notification.kind];
  const unread = !notification.readAt;
  const { taskId } = notification;

  function open() {
    if (taskId) openTask(taskId);
    popUps.hide(popUpId(notification));
    onOpen();
  }

  function snooze(minutes: number) {
    updateTask.mutate({ id: taskId!, remindAt: dayjs().add(minutes, "minute").toISOString() });
    popUps.hide(popUpId(notification));
  }

  return (
    <Group
      gap="sm"
      wrap="nowrap"
      align="flex-start"
      px="md"
      py="sm"
      bg={unread ? "var(--mantine-color-blue-light)" : undefined}
    >
      <ThemeIcon variant="light" color={color} radius="xl" size="md">
        <Icon size={16} />
      </ThemeIcon>
      <Stack gap={4} style={{ flex: 1, minWidth: 0 }}>
        <Group gap={6} wrap="nowrap" align="flex-start" justify="space-between">
          <Text size="sm" fw={unread ? 600 : 500} style={{ overflowWrap: "anywhere" }}>
            {notificationTitle(notification)}
          </Text>
          {unread && (
            <Box
              mt={6}
              w={8}
              h={8}
              style={{ borderRadius: "50%", flexShrink: 0 }}
              bg="blue"
              aria-label="Unread"
            />
          )}
        </Group>
        {notification.message && (
          <Text size="xs" c="dimmed" style={{ overflowWrap: "anywhere" }}>
            {notification.message}
          </Text>
        )}
        <Text size="xs" c="dimmed" title={formatDateTime(notification.createdAt)}>
          {fromNow(notification.createdAt)}
        </Text>
        <Group gap={6}>
          {taskId && (
            <Button size="compact-xs" variant="light" onClick={open}>
              {notification.kind === "alert" ? "Open" : "Open task"}
            </Button>
          )}
          {notification.canSnooze && (
            <>
              <Button size="compact-xs" variant="default" onClick={() => snooze(10)}>
                In 10 min
              </Button>
              <Button size="compact-xs" variant="default" onClick={() => snooze(60)}>
                In 1 hour
              </Button>
            </>
          )}
          {notification.undoPath &&
            (notification.purgedAt ? (
              <Text size="xs" c="dimmed">
                Deleted permanently {fromNow(notification.purgedAt)}
              </Text>
            ) : notification.undoneAt ? (
              <Text size="xs" c="dimmed">
                Restored {fromNow(notification.undoneAt)}
              </Text>
            ) : (
              <>
                <Button
                  size="compact-xs"
                  variant="default"
                  loading={undo.isPending}
                  onClick={() => undo.mutate(notification.undoPath!)}
                >
                  Undo
                </Button>
                {notification.purgePath && <PurgeButton purgePath={notification.purgePath} />}
              </>
            ))}
        </Group>
      </Stack>
    </Group>
  );
}

/**
 * "Delete permanently", next to Undo for a deleted note or entry (#76). It can't be undone, so
 * the first click asks, and a second one deletes.
 */
function PurgeButton({ purgePath }: { purgePath: string }) {
  const purge = usePurge();
  const [sure, setSure] = useState(false);
  return sure ? (
    <>
      <Button
        size="compact-xs"
        color="red"
        loading={purge.isPending}
        onClick={() => purge.mutate(purgePath)}
      >
        Delete for good
      </Button>
      <Button size="compact-xs" variant="subtle" color="gray" onClick={() => setSure(false)}>
        Keep
      </Button>
    </>
  ) : (
    <Button size="compact-xs" variant="subtle" color="red" onClick={() => setSure(true)}>
      Delete permanently
    </Button>
  );
}
