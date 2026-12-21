import type { Notification, SubtaskProgress, TaskPriority } from "@workhub/shared";
import dayjs from "dayjs";
import relativeTime from "dayjs/plugin/relativeTime";

dayjs.extend(relativeTime);

/** Mantine colour for each status, used by badges and buttons. */
export const PRIORITY_COLORS: Record<TaskPriority, string> = {
  none: "gray",
  low: "teal",
  medium: "orange",
  high: "red",
};

/** How a task is named in a list or a message: "#73 – Fix the header". */
export const taskLabel = (id: number, title: string) => `#${id} – ${title}`;

/**
 * Subtasks done out of those still wanted: a cancelled subtask isn't done, and isn't left to do
 * either, so it's out of both numbers (#69).
 */
export const subtasksLeft = ({ done, cancelled, total }: SubtaskProgress) => ({
  done,
  total: total - cancelled,
});

/** "2/3", as a task's row shows its subtasks. */
export const subtaskCount = (progress: SubtaskProgress) => {
  const { done, total } = subtasksLeft(progress);
  return `${done}/${total}`;
};

/** A notification's title: an alert's is its task's, so it's named like the task. */
export const notificationTitle = (notification: Notification) =>
  notification.kind === "alert" && notification.taskId !== null
    ? taskLabel(notification.taskId, notification.title)
    : notification.title;

/** Today's date on this computer, e.g. "2026-11-29". */
export const todayDate = () => dayjs().format("YYYY-MM-DD");

/** The format Mantine's date-time pickers work in: local time, without a time zone. */
export const PICKER_FORMAT = "YYYY-MM-DD HH:mm:ss";

/** "29 Nov 2026" */
export const formatDate = (date: string) => dayjs(date).format("D MMM YYYY");

/** "29 Nov 2026, 14:05", in this computer's time zone. */
export const formatDateTime = (iso: string) => dayjs(iso).format("D MMM YYYY, HH:mm");

/**
 * Since when a task has been on My day, for one left over from an earlier day: "Since yesterday",
 * "Since Fri 18 Dec".
 */
export function myDaySinceLabel(since: string, today = todayDate()): string {
  const days = dayjs(today).diff(dayjs(since), "day");
  if (days === 1) return "Since yesterday";
  return `Since ${dayjs(since).format(days < 7 ? "ddd D MMM" : "D MMM")}`;
}

/** "3 days ago" */
export const fromNow = (iso: string) => dayjs(iso).fromNow();

/** A short, friendly label for a due date, with a colour that gets louder as it gets closer. */
export function dueLabel(dueDate: string, today = todayDate()): { label: string; color: string } {
  const days = dayjs(dueDate).diff(dayjs(today), "day");
  if (days < -1) return { label: `${-days} days overdue`, color: "red" };
  if (days === -1) return { label: "Yesterday", color: "red" };
  if (days === 0) return { label: "Today", color: "orange" };
  if (days === 1) return { label: "Tomorrow", color: "yellow" };
  if (days < 7) return { label: dayjs(dueDate).format("dddd"), color: "gray" };
  const sameYear = dayjs(dueDate).year() === dayjs(today).year();
  return { label: dayjs(dueDate).format(sameYear ? "D MMM" : "D MMM YYYY"), color: "gray" };
}

/** Turns "acme.com" into a link that works; leaves full URLs alone. */
export function toUrl(domainOrUrl: string): string {
  return /^https?:\/\//i.test(domainOrUrl) ? domainOrUrl : `https://${domainOrUrl}`;
}

/** True for text that looks like a web address, so it can be shown as a link. */
export const looksLikeUrl = (text: string) => /^(https?:\/\/|www\.)\S+$/i.test(text.trim());

/** When an alert goes off, short: "14:00", "Tomorrow 9:30", "Fri 10:30" or "18 Dec, 8:00". */
export function alertLabel(iso: string, now = dayjs()): string {
  const at = dayjs(iso);
  const days = at.startOf("day").diff(now.startOf("day"), "day");
  if (days === 0) return at.format("H:mm");
  if (days === 1) return `Tomorrow ${at.format("H:mm")}`;
  if (days > 1 && days < 7) return at.format("ddd H:mm");
  return at.format(at.year() === now.year() ? "D MMM, H:mm" : "D MMM YYYY, H:mm");
}

/** A running timer's time so far, as a clock: "4:07", "1:05:12". */
export function formatClock(totalSeconds: number): string {
  const whole = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = String(whole % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/** When a backup was made, short: "today 9:12", "yesterday 21:30" or "18 Dec, 8:00". */
export function backupLabel(iso: string, now = dayjs()): string {
  const at = dayjs(iso);
  const days = now.startOf("day").diff(at.startOf("day"), "day");
  if (days === 0) return `today ${at.format("H:mm")}`;
  if (days === 1) return `yesterday ${at.format("H:mm")}`;
  return at.format(at.year() === now.year() ? "D MMM, H:mm" : "D MMM YYYY, H:mm");
}

/** A file's size, short: "840 KB", "2.4 MB". */
export function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
