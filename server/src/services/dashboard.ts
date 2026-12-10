import { and, asc, desc, eq, gte, inArray, isNotNull, lt, lte, sql, type SQL } from "drizzle-orm";
import { OPEN_STATUS_CATEGORIES, type Dashboard, type DashboardGroup } from "@workhub/shared";
import type { DbOrTx } from "../db";
import { clients, tasks } from "../db/schema";
import {
  addDays,
  dateInZone,
  daysBefore,
  daysBetween,
  mondayOf,
  serverTimeZone,
} from "../lib/time";
import { listGroups } from "./groups";
import { getSettings } from "./settings";
import { listTasks } from "./tasks";
import { statusIn, statusCountsForStuck } from "./task-statuses";

/** The ranges for "how long tasks take from start to Done". */
const DURATION_BUCKETS = [
  { label: "Under a day", minDays: 0, maxDays: 1 },
  { label: "1–3 days", minDays: 1, maxDays: 3 },
  { label: "3–7 days", minDays: 3, maxDays: 7 },
  { label: "1–2 weeks", minDays: 7, maxDays: 14 },
  { label: "2–4 weeks", minDays: 14, maxDays: 28 },
  { label: "Over 4 weeks", minDays: 28, maxDays: null },
];

/**
 * Everything the dashboard shows, computed in one go. Days and weeks are counted in the
 * caller's time zone: a task finished on Monday at 00:30 in Warsaw belongs to that week,
 * although in UTC it was still Sunday.
 *
 * Subtasks count everywhere, as tasks of their own: they have their own status, due date
 * and timestamps, and the Today and Stuck views list them too. So every number here matches
 * what you can find in the task lists. The only place they're told apart is summary.open,
 * which also says how many of the open tasks are subtasks.
 */
export function getDashboard(
  db: DbOrTx,
  options: { weeks?: number; timeZone?: string } = {},
  now = new Date(),
): Dashboard {
  const weeks = options.weeks ?? 12;
  const timeZone = options.timeZone ?? serverTimeZone();
  const today = dateInZone(now, timeZone);
  const thisWeek = mondayOf(today);
  const firstWeek = addDays(thisWeek, -7 * (weeks - 1));
  const { stuckAfterDays } = getSettings(db);

  // The chart's series: the groups in their order, then "No group". As on the Clients page, the
  // clients of a deleted group count as having no group.
  const activeGroups = listGroups(db, { includeDeleted: false });
  const activeGroupIds = new Set(activeGroups.map((group) => group.id));
  const groupOf = (groupId: number | null) =>
    groupId !== null && activeGroupIds.has(groupId) ? groupId : null;
  const groups: DashboardGroup[] = [
    ...activeGroups.map(({ id, name, color }) => ({ id, name, color })),
    { id: null, name: "No group", color: "gray" },
  ];

  // Tasks and subtasks moved to a done status in the period (not cancelled ones). endedAt is in UTC,
  // so the query starts a day early, and then each task is placed by its date where you are.
  const finished = db
    .select({ startedAt: tasks.startedAt, endedAt: tasks.endedAt, groupId: clients.groupId })
    .from(tasks)
    .leftJoin(clients, eq(tasks.clientId, clients.id))
    .where(and(statusIn(["done"]), gte(tasks.endedAt, addDays(firstWeek, -1))))
    .all()
    .map((row) => ({
      startedAt: row.startedAt,
      endedAt: row.endedAt!,
      endedOn: dateInZone(new Date(row.endedAt!), timeZone),
      groupId: groupOf(row.groupId),
    }))
    .filter((row) => row.endedOn >= firstWeek && row.endedOn <= today);

  // Finished per week and group. Every week of the period is listed, even an empty one.
  const perWeek = new Map<string, Map<number | null, number>>();
  for (let i = 0; i < weeks; i++) perWeek.set(addDays(firstWeek, 7 * i), new Map());
  for (const row of finished) {
    const counts = perWeek.get(mondayOf(row.endedOn))!;
    counts.set(row.groupId, (counts.get(row.groupId) ?? 0) + 1);
  }
  const finishedPerWeek = [...perWeek].map(([weekStart, counts]) => ({
    weekStart,
    done: groups
      .filter((group) => counts.has(group.id))
      .map((group) => ({ groupId: group.id, count: counts.get(group.id)! })),
  }));

  // How long the finished tasks took from their first move to In progress until Done.
  const durations = finished
    .filter((row) => row.startedAt !== null)
    .map((row) => Math.max(0, daysBetween(row.startedAt!, row.endedAt)))
    .sort((a, b) => a - b);
  const buckets = DURATION_BUCKETS.map((bucket) => ({
    ...bucket,
    count: durations.filter(
      (days) => days >= bucket.minDays && (bucket.maxDays === null || days < bucket.maxDays),
    ).length,
  }));

  // The numbers at the top. Each matches what the view of the same name lists.
  const countTasks = (...conditions: SQL[]) =>
    db
      .select({ count: sql<number>`count(*)` })
      .from(tasks)
      .where(and(...conditions))
      .get()!.count;
  const isOpen = statusIn(OPEN_STATUS_CATEGORIES);
  const summary = {
    open: countTasks(isOpen),
    openSubtasks: countTasks(isOpen, isNotNull(tasks.parentId)),
    dueToday: countTasks(isOpen, isNotNull(tasks.dueDate), lte(tasks.dueDate, today)),
    overdue: countTasks(isOpen, isNotNull(tasks.dueDate), lt(tasks.dueDate, today)),
    stuck: countTasks(
      statusCountsForStuck(),
      lte(tasks.statusChangedAt, daysBefore(stuckAfterDays, now)),
    ),
    doneThisWeek: finished.filter((row) => row.endedOn >= thisWeek).length,
  };

  // Open tasks and subtasks per client, most first. Tasks without a client are one more row.
  const openPerClient = db
    .select({
      clientId: tasks.clientId,
      name: clients.name,
      groupId: clients.groupId,
      deletedAt: clients.deletedAt,
      count: sql<number>`count(*)`,
    })
    .from(tasks)
    .leftJoin(clients, eq(tasks.clientId, clients.id))
    .where(isOpen)
    .groupBy(tasks.clientId)
    .orderBy(desc(sql`count(*)`), asc(sql`${clients.name} collate nocase`))
    .all()
    .map((row) => {
      const groupId = groupOf(row.groupId);
      return {
        clientId: row.clientId,
        name: row.name ?? "No client",
        groupId,
        color: groups.find((group) => group.id === groupId)!.color,
        deleted: row.deletedAt !== null,
        count: row.count,
      };
    });

  const stuckTasks = listTasks(db, {
    view: "stuck",
    includeSubtasks: "true",
    sort: "status_changed",
    limit: 5,
  }).items;

  return {
    timeZone,
    today,
    weeks,
    stuckAfterDays,
    summary,
    groups,
    finishedPerWeek,
    openPerClient,
    durations: {
      started: durations.length,
      notStarted: finished.length - durations.length,
      medianDays: median(durations),
      buckets,
    },
    stuckTasks,
  };
}

/** The middle value of sorted numbers, rounded to one decimal; null when there are none. */
function median(sorted: number[]): number | null {
  if (sorted.length === 0) return null;
  const middle = Math.floor(sorted.length / 2);
  const value =
    sorted.length % 2 === 1 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
  return Math.round(value * 10) / 10;
}
