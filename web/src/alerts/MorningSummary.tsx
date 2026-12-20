import { Anchor, Stack, Text } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconSunrise } from "@tabler/icons-react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef } from "react";
import { useNavigate } from "react-router";
import { tasksQuery } from "../api/tasks";
import { useOpenTask } from "../components/tasks/useOpenTask";
import { todayDate } from "../lib/format";
import { useNow } from "../lib/useNow";
import { summaryLines, type SummaryLine } from "./morningSummary";

/** The day (YYYY-MM-DD) this browser last showed the summary. */
const SHOWN_KEY = "workhub.morningSummaryShown";
/** "off" turns the summary off in this browser. Anything else, or nothing, is on. */
const SETTING_KEY = "workhub.morningSummary";
const POP_UP_ID = "morning-summary";
/** How often it notices that a new day began while the app stays open. */
const DAY_CHECK_EVERY_MS = 60_000;

const read = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage is blocked: the summary may then come again after a reload, which is harmless.
  }
};

export const isMorningSummaryOn = () => read(SETTING_KEY) !== "off";
export const setMorningSummaryOn = (on: boolean) => write(SETTING_KEY, on ? "on" : "off");

/** Asks the API for what the summary needs. These are the same lists the alert watcher uses. */
async function loadLines(queryClient: QueryClient) {
  const today = todayDate();
  const [due, stuck, open] = await Promise.all([
    queryClient.fetchQuery({
      ...tasksQuery({ view: "today", includeSubtasks: "true", today }),
      staleTime: 0,
    }),
    // Only the number is needed, so one row is enough.
    queryClient.fetchQuery({
      ...tasksQuery({ view: "stuck", includeSubtasks: "true", limit: 1 }),
      staleTime: 0,
    }),
    queryClient.fetchQuery({
      ...tasksQuery({ view: "open", includeSubtasks: "true", limit: 1000 }),
      staleTime: 0,
    }),
  ]);
  return summaryLines({
    today,
    dueTasks: due.items,
    stuckCount: stuck.total,
    openTasks: open.items,
  });
}

/** Shows the summary pop-up: the same place and look as an alert's. */
export function useShowMorningSummary() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { openTask } = useOpenTask();
  // The pop-up stays open while you move around, so its links use the latest functions, not the
  // ones from when it was drawn.
  const go = useRef({ navigate, openTask });
  useEffect(() => {
    go.current = { navigate, openTask };
  }, [navigate, openTask]);

  /** With `preview`, a day without anything to report still shows a pop-up saying so. */
  return useCallback(
    async (preview = false) => {
      const lines = await loadLines(queryClient);
      // The day is written just before showing, so a reload or a second tab doesn't repeat it.
      if (!preview) {
        if (read(SHOWN_KEY) === todayDate()) return;
        write(SHOWN_KEY, todayDate());
      }
      if (lines.length === 0 && !preview) return;
      const open = (line: SummaryLine) => {
        if (line.target.kind === "task") go.current.openTask(line.target.id);
        else void go.current.navigate(line.target.to);
        notifications.hide(POP_UP_ID);
      };
      notifications.show({
        id: POP_UP_ID,
        color: "blue",
        icon: <IconSunrise size={18} />,
        title: "Your day",
        autoClose: false,
        withCloseButton: true,
        message: (
          <Stack gap={4}>
            {lines.length === 0 && (
              <Text size="sm" c="dimmed">
                Nothing needs you right now.
              </Text>
            )}
            {lines.map((line) => (
              <Anchor
                key={line.key}
                component="button"
                type="button"
                size="sm"
                ta="left"
                onClick={() => open(line)}
              >
                {line.text}
              </Anchor>
            ))}
          </Stack>
        ),
      });
    },
    [queryClient],
  );
}

/**
 * Runs on every page and draws nothing itself: the first time the app is opened on a day in this
 * browser, it shows one pop-up with what needs you. It checks again once a minute, so an app left
 * open past midnight gets the next day's summary too. It asks the API only when a summary is due.
 */
export function MorningSummary() {
  const show = useShowMorningSummary();
  const now = useNow(DAY_CHECK_EVERY_MS);
  const busy = useRef(false);

  useEffect(() => {
    if (busy.current || !isMorningSummaryOn() || read(SHOWN_KEY) === todayDate()) return;
    busy.current = true;
    show()
      // If the API can't be reached, nothing is remembered and the next check tries again.
      .catch(() => undefined)
      .finally(() => {
        busy.current = false;
      });
  }, [now, show]);

  return null;
}
