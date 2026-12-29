import {
  and,
  asc,
  desc,
  eq,
  exists,
  gt,
  inArray,
  isNotNull,
  isNull,
  lte,
  or,
  sql,
  type SQL,
  type SQLWrapper,
} from "drizzle-orm";
import {
  CLOSED_STATUS_CATEGORIES,
  defaultTaskSort,
  isClosedCategory,
  OPEN_STATUS_CATEGORIES,
  TASK_DATE_FIELDS,
  TASK_PRIORITIES,
  TASK_DATE_LABELS,
  type Color,
  type MyDay,
  type Progress,
  type SubtaskProgress,
  type Task,
  type TaskChangeField,
  type TaskCreate,
  type TaskDateField,
  type TaskDetail,
  type TaskListFilters,
  type TaskOrder,
  type TaskView,
  type TaskPriority,
  type TaskSort,
  type StatusCategory,
  type TaskTag,
  type TaskUpdate,
} from "@workhub/shared";
import { alias } from "drizzle-orm/sqlite-core";
import type { Db, DbOrTx } from "../db";
import {
  checklistItems,
  clients,
  projects,
  tags,
  taskEvents,
  taskNoteEntries,
  taskNotes,
  tasks,
  taskStatuses,
  taskTags,
} from "../db/schema";
import { searchTerms, type SearchTerm } from "../lib/search";
import { blankToNull, escapeLike } from "../lib/text";
import { addDays, daysBefore, localDate, nowIso, toUtc } from "../lib/time";
import { getAgentChat } from "./agent-chats";
import { getSettings } from "./settings";
import { logChangeOf } from "./change-log";
import { requireActiveClient } from "./clients";
import { badRequest, notFound } from "./errors";
import { loadNotesOfTasks } from "./notes";
import {
  myDayDates,
  myDayTaskIds,
  putOnMyDay,
  reopenedTask,
  retireFinished,
  takeOffMyDay,
} from "./my-day";
import { requireActiveProject } from "./projects";
import { resolveTagIds } from "./tags";
import { listTimeEntries, stopTimerOfClosedTask, trackedTime } from "./time-entries";
import { recordTaskEvent, type TaskEventValues } from "./task-events";
import {
  defaultStatus,
  findStatus,
  requireActiveStatus,
  statusCountsForStuck,
  statusIn,
  statusInSql,
  type StatusRow,
} from "./task-statuses";

type TaskRow = typeof tasks.$inferSelect;

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

/** A subtask's parent: the same table again, under another name. */
const parentTasks = alias(tasks, "parent");

/**
 * Tasks with their client's and project's names, which every list shows, a parent's title, and
 * what their status means (its category, and whether it counts for stuck).
 */
function selectTasks(db: DbOrTx) {
  return db
    .select({
      task: tasks,
      statusCategory: taskStatuses.category,
      statusCountsForStuck: taskStatuses.countsForStuck,
      clientName: clients.name,
      groupId: clients.groupId,
      projectName: projects.name,
      parentTitle: parentTasks.title,
    })
    .from(tasks)
    .innerJoin(taskStatuses, eq(tasks.status, taskStatuses.key))
    .leftJoin(clients, eq(tasks.clientId, clients.id))
    .leftJoin(projects, eq(tasks.projectId, projects.id))
    .leftJoin(parentTasks, eq(tasks.parentId, parentTasks.id));
}

type TaskRows = ReturnType<ReturnType<typeof selectTasks>["all"]>;

/**
 * Turns database rows into API tasks. Tags and progress counts for all the rows are loaded
 * with one query each, instead of one query per task.
 */
function toTasks(db: DbOrTx, rows: TaskRows, now = new Date()): Task[] {
  const ids = rows.map((row) => row.task.id);
  if (ids.length === 0) return [];

  const tagsByTask = new Map<number, TaskTag[]>();
  const tagRows = db
    .select({ taskId: taskTags.taskId, id: tags.id, name: tags.name, color: tags.color })
    .from(taskTags)
    .innerJoin(tags, eq(taskTags.tagId, tags.id))
    .where(and(inArray(taskTags.taskId, ids), isNull(tags.deletedAt)))
    .orderBy(asc(tags.position), asc(sql`${tags.name} collate nocase`))
    .all();
  for (const { taskId, id, name, color } of tagRows) {
    tagsByTask.set(taskId, [
      ...(tagsByTask.get(taskId) ?? []),
      { id, name, color: color as Color },
    ]);
  }

  const checklistByTask = new Map<number, Progress>();
  const checklistRows = db
    .select({
      taskId: checklistItems.taskId,
      total: sql<number>`count(*)`,
      done: sql<number>`sum(${checklistItems.done})`,
    })
    .from(checklistItems)
    .where(inArray(checklistItems.taskId, ids))
    .groupBy(checklistItems.taskId)
    .all();
  for (const { taskId, total, done } of checklistRows) checklistByTask.set(taskId, { done, total });

  const subtasksByTask = new Map<number, SubtaskProgress>();
  const subtaskRows = db
    .select({
      parentId: tasks.parentId,
      total: sql<number>`count(*)`,
      // A cancelled subtask isn't done (#69): it's counted on its own.
      done: sql<number>`sum(case when ${statusIn(["done"])} then 1 else 0 end)`,
      cancelled: sql<number>`sum(case when ${statusIn(["cancelled"])} then 1 else 0 end)`,
      // The rank of the most urgent open subtask (0 = high), or null when none is open.
      openRank: sql<
        number | null
      >`min(case when ${statusIn(OPEN_STATUS_CATEGORIES)} then ${priorityRank} end)`,
      openDueDate: sql<
        string | null
      >`min(case when ${statusIn(OPEN_STATUS_CATEGORIES)} then ${tasks.dueDate} end)`,
    })
    .from(tasks)
    .where(inArray(tasks.parentId, ids))
    .groupBy(tasks.parentId)
    .all();
  const subtaskRankByTask = new Map<number, number>();
  const subtaskDueByTask = new Map<number, string>();
  for (const { parentId, total, done, cancelled, openRank, openDueDate } of subtaskRows) {
    if (openDueDate !== null) subtaskDueByTask.set(parentId!, openDueDate);
    subtasksByTask.set(parentId!, { done, cancelled, total });
    if (openRank !== null) subtaskRankByTask.set(parentId!, openRank);
  }

  const timeByTask = trackedTime(db, ids);
  const myDayByTask = myDayDates(db, ids, localDate(now));

  const stuckBefore = daysBefore(getSettings(db).stuckAfterDays, now);
  const none: Progress = { done: 0, total: 0 };

  return rows.map((row) => ({
    ...row.task,
    statusCategory: row.statusCategory,
    effectivePriority:
      PRIORITY_BY_RANK[
        Math.min(
          PRIORITY_BY_RANK.indexOf(row.task.priority),
          subtaskRankByTask.get(row.task.id) ?? 3,
        )
      ]!,
    effectiveDueDate: earliest(row.task.dueDate, subtaskDueByTask.get(row.task.id) ?? null),
    clientName: row.clientName,
    groupId: row.groupId,
    projectName: row.projectName,
    parentTitle: row.parentTitle,
    tags: tagsByTask.get(row.task.id) ?? [],
    checklistProgress: checklistByTask.get(row.task.id) ?? none,
    subtaskProgress: subtasksByTask.get(row.task.id) ?? { ...none, cancelled: 0 },
    myDaySince: myDayByTask.get(row.task.id) ?? null,
    trackedSeconds: timeByTask.get(row.task.id)?.trackedSeconds ?? 0,
    timerStartedAt: timeByTask.get(row.task.id)?.timerStartedAt ?? null,
    isStuck: row.statusCountsForStuck && row.task.statusChangedAt <= stuckBefore,
  }));
}

/** The earlier of two due dates; null is none. */
const earliest = (a: string | null, b: string | null) =>
  a === null || (b !== null && b < a) ? b : a;

/** Priorities from most to least urgent: a priority's rank is its place here. */
const PRIORITY_BY_RANK: readonly TaskPriority[] = ["high", "medium", "low", "none"];

const rankOf = (column: string) =>
  `case ${column} when 'high' then 0 when 'medium' then 1 when 'low' then 2 else 3 end`;
const priorityRank = sql.raw(rankOf(`"priority"`));

/**
 * The status categories a view lists. A subtask is shown under its parent, unless the parent isn't
 * in the view: then it's listed on its own, so it can't get lost. An open subtask of a closed task
 * is in Open, a done subtask of a task still open is in Done.
 */
const VIEW_CATEGORIES: Partial<Record<TaskView, readonly StatusCategory[]>> = {
  open: OPEN_STATUS_CATEGORIES,
  done: ["done"],
  cancelled: ["cancelled"],
  closed: CLOSED_STATUS_CATEGORIES,
};

/** A task without a parent, or whose parent isn't in these status categories. Raw SQL for the
 * same reason as effectiveRank. */
const parentNotIn = (categories: readonly StatusCategory[]) =>
  sql.raw(
    `not exists (select 1 from "tasks" p where p.id = "tasks"."parent_id" and ${statusInSql(categories, "p.status")})`,
  );

/**
 * The rank of a task's effective priority: its own, or its most urgent open subtask's when that
 * is more urgent, so a parent sorts with its most urgent subtask. Written as plain SQL because
 * Drizzle doesn't name the outer table's columns inside a subquery.
 */
const effectiveRank = sql.raw(
  `min(${rankOf(`"tasks"."priority"`)}, coalesce((select min(${rankOf("s.priority")}) from "tasks" s where s.parent_id = "tasks"."id" and ${statusInSql(OPEN_STATUS_CATEGORIES, "s.status")}), 3))`,
);
/** The same for the due date: its own, or its open subtasks' earliest when that is sooner. */
const effectiveDue = `(select min(d) from (select "tasks"."due_date" as d union all select s.due_date from "tasks" s where s.parent_id = "tasks"."id" and ${statusInSql(OPEN_STATUS_CATEGORIES, "s.status")}))`;
const byEffectiveDue = [sql.raw(`${effectiveDue} is null`), sql.raw(effectiveDue)];

/**
 * How lists are sorted. `position` is the order set by dragging (orderTasks): in smart and due it
 * only orders tasks that are equal on everything before it. For a subtask it is its place in its
 * parent's panel (sort=position).
 */
const SORTS: Record<TaskSort, SQL[]> = {
  smart: [
    effectiveRank,
    ...byEffectiveDue,
    asc(tasks.position),
    desc(tasks.createdAt),
    desc(tasks.id),
  ],
  position: [asc(tasks.position), asc(tasks.createdAt), asc(tasks.id)],
  due: [...byEffectiveDue, effectiveRank, asc(tasks.position), desc(tasks.createdAt)],
  created: [desc(tasks.createdAt), desc(tasks.id)],
  updated: [desc(tasks.updatedAt), desc(tasks.id)],
  ended: [sql`${tasks.endedAt} is null`, desc(tasks.endedAt), desc(tasks.id)],
  alert: [sql`${tasks.remindAt} is null`, asc(tasks.remindAt), asc(tasks.id)],
  status_changed: [asc(tasks.statusChangedAt), asc(tasks.id)],
};

/**
 * Whether a task matches one word of a search: its number, title, client, project, tags, status,
 * priority, CRM link or external id, due date or alert date, or a note (its label or an entry;
 * deleted ones don't count). Subqueries rather than joins, so the count of matches can use it too.
 */
function matchesSearch(db: DbOrTx, term: SearchTerm): SQL {
  const pattern = `%${escapeLike(term.text)}%`;
  const like = (column: SQLWrapper) => sql`${column} like ${pattern} escape '\\'`;
  const one = { one: sql`1` };
  const inNotes = db
    .select(one)
    .from(taskNotes)
    .leftJoin(
      taskNoteEntries,
      and(eq(taskNoteEntries.noteId, taskNotes.id), isNull(taskNoteEntries.deletedAt)),
    )
    .where(
      and(
        eq(taskNotes.taskId, tasks.id),
        isNull(taskNotes.deletedAt),
        or(like(taskNotes.label), like(taskNoteEntries.body)),
      ),
    );
  const inClient = db
    .select(one)
    .from(clients)
    .where(and(eq(clients.id, tasks.clientId), like(clients.name)));
  const inProject = db
    .select(one)
    .from(projects)
    .where(and(eq(projects.id, tasks.projectId), like(projects.name)));
  const inTags = db
    .select(one)
    .from(taskTags)
    .innerJoin(tags, eq(tags.id, taskTags.tagId))
    .where(and(eq(taskTags.taskId, tasks.id), isNull(tags.deletedAt), like(tags.name)));
  const inStatus = db
    .select(one)
    .from(taskStatuses)
    .where(and(eq(taskStatuses.key, tasks.status), like(taskStatuses.label)));
  // The alert as the local date it falls on, like the due date.
  const alertDate = sql`date(${tasks.remindAt}, 'localtime')`;
  const word = term.text.toLowerCase();

  return or(
    term.id !== undefined ? eq(tasks.id, term.id) : undefined,
    like(tasks.title),
    like(tasks.externalUrl),
    like(tasks.externalId),
    like(tasks.dueDate),
    like(alertDate),
    term.date ? sql`${tasks.dueDate} like ${`%${term.date}`}` : undefined,
    term.date ? sql`${alertDate} like ${`%${term.date}`}` : undefined,
    (TASK_PRIORITIES as readonly string[]).includes(word) && word !== "none"
      ? eq(tasks.priority, word as TaskPriority)
      : undefined,
    exists(inClient),
    exists(inProject),
    exists(inTags),
    exists(inStatus),
    exists(inNotes),
  )!;
}

/** Lists tasks matching the filters. See TaskListQuerySchema for what each filter means. */
export function listTasks(db: DbOrTx, filters: TaskListFilters): { items: Task[]; total: number } {
  const view = filters.view ?? "open";
  const today = filters.today ?? localDate();
  const conditions: (SQL | undefined)[] = [];

  switch (view) {
    case "open":
      conditions.push(statusIn(OPEN_STATUS_CATEGORIES));
      break;
    case "today":
      conditions.push(
        statusIn(OPEN_STATUS_CATEGORIES),
        isNotNull(tasks.dueDate),
        lte(tasks.dueDate, today),
      );
      break;
    case "upcoming":
      conditions.push(
        statusIn(OPEN_STATUS_CATEGORIES),
        gt(tasks.dueDate, today),
        lte(tasks.dueDate, addDays(today, 7)),
      );
      break;
    case "stuck":
      conditions.push(
        statusCountsForStuck(),
        lte(tasks.statusChangedAt, daysBefore(getSettings(db).stuckAfterDays)),
      );
      break;
    case "done":
      conditions.push(statusIn(["done"]));
      break;
    case "cancelled":
      conditions.push(statusIn(["cancelled"]));
      break;
    case "closed":
      conditions.push(statusIn(CLOSED_STATUS_CATEGORIES));
      break;
    case "all":
      break;
  }

  if (filters.status) conditions.push(inArray(tasks.status, [filters.status].flat()));
  if (filters.agentAllowed)
    conditions.push(eq(tasks.agentAllowed, filters.agentAllowed === "true"));
  // Each of these filters takes one value or a list; a task matches any value in the list.
  const list = <T>(value: T | T[] | undefined) => (value === undefined ? [] : [value].flat());
  const priorities = list(filters.priority);
  if (priorities.length) conditions.push(inArray(tasks.priority, priorities));
  const groupIds = list(filters.groupId);
  if (groupIds.length) conditions.push(inArray(clients.groupId, groupIds));
  const clientIds = list(filters.clientId);
  if (clientIds.length) conditions.push(inArray(tasks.clientId, clientIds));
  const projectIds = list(filters.projectId);
  if (projectIds.length) conditions.push(inArray(tasks.projectId, projectIds));
  if (filters.parentId) conditions.push(eq(tasks.parentId, filters.parentId));
  const tagIds = list(filters.tagId);
  const hasTags = (ids: number[]) =>
    exists(
      db
        .select({ one: sql`1` })
        .from(taskTags)
        .where(and(eq(taskTags.taskId, tasks.id), inArray(taskTags.tagId, ids))),
    );
  if (tagIds.length && filters.tagMatch === "all") {
    // Every tag: one check for each.
    for (const tagId of tagIds) conditions.push(hasTags([tagId]));
  } else if (tagIds.length) {
    conditions.push(hasTags(tagIds));
  }
  if (filters.q) {
    // Every word must match somewhere: "garett waiting" finds Garett's waiting tasks.
    for (const term of searchTerms(filters.q)) conditions.push(matchesSearch(db, term));
  }
  if (filters.hasAlert === "true") conditions.push(isNotNull(tasks.remindAt));
  if (filters.hasAlert === "false") conditions.push(isNull(tasks.remindAt));
  if (filters.includeSubtasks !== "true" && !filters.parentId) {
    // Subtasks are shown under their parent, or on their own when it isn't in the view.
    const categories = VIEW_CATEGORIES[view];
    conditions.push(categories ? parentNotIn(categories) : isNull(tasks.parentId));
  }

  const where = and(...conditions);
  // Views of finished tasks are latest first unless asked otherwise.
  const sort = filters.sort ?? defaultTaskSort(view);
  const rows = selectTasks(db)
    .where(where)
    .orderBy(...SORTS[sort])
    .limit(filters.limit ?? 500)
    .offset(filters.offset ?? 0)
    .all();
  const { total } = db
    .select({ total: sql<number>`count(*)` })
    .from(tasks)
    .leftJoin(clients, eq(tasks.clientId, clients.id))
    .where(where)
    .get()!;

  return { items: toTasks(db, rows), total };
}

/**
 * The tasks on My day today, in their own order (my-day.ts), with those finished earlier today,
 * which drop off tomorrow. Tasks finished on an earlier day are taken off first.
 */
export function listMyDay(db: Db, now = new Date()): MyDay {
  const today = localDate(now);
  db.transaction((tx) => retireFinished(tx, today));
  const ids = myDayTaskIds(db, today);
  const rows = new Map(
    selectTasks(db)
      .where(inArray(tasks.id, ids))
      .all()
      .map((row) => [row.task.id, row]),
  );
  return {
    today,
    items: toTasks(
      db,
      ids.flatMap((id) => rows.get(id) ?? []),
      now,
    ),
  };
}

/**
 * Keeps a task's updatedAt as it is in an update, which the schema would otherwise set to now.
 * Reordering doesn't change a task: the first drag numbers every top-level task, and they'd all
 * look updated at that moment, which spoils the Updated sort.
 */
const keepUpdatedAt = { updatedAt: sql`${tasks.updatedAt}` };

/**
 * The order set by dragging: puts these tasks in this order among themselves, by handing their
 * positions out again in the new order. They're either top-level tasks, or subtasks of one task
 * (their order in its panel, and under it in a list). Tasks that weren't sent keep theirs, so a
 * list that shows only some tasks (one client's) doesn't move the others.
 *
 * With `after`, they go right after that task instead, and every sibling below it moves down by as
 * many places as they need, which keeps the others in their order.
 *
 * Top-level tasks start at position 0, and a new one gets 0 (the top of its place, as the newest);
 * a new subtask goes after its siblings. Shared positions can't be handed out in an order, so the
 * first time one of these tasks (or `after`) shares its position, all its siblings (all top-level
 * tasks, or the parent's subtasks) are numbered 1, 2, 3… in the order they're listed in now, which
 * moves nothing. Not recorded in the history, like other reordering.
 */
export function orderTasks(db: Db, { ids, after = null }: TaskOrder): void {
  if (after !== null && ids.includes(after)) {
    badRequest("after_itself", `Task ${after} can't go after itself: leave it out of ids.`);
  }
  db.transaction((tx) => {
    // The tasks whose positions the new ones come from.
    const from = after === null ? ids : [after];
    const positionsOf = () =>
      new Map(
        tx
          .select({ id: tasks.id, position: tasks.position })
          .from(tasks)
          .where(inArray(tasks.id, from))
          .all()
          .map((row) => [row.id, row.position]),
      );
    const sent = after === null ? ids : [...ids, after];
    const rows = tx
      .select({ id: tasks.id, parentId: tasks.parentId })
      .from(tasks)
      .where(inArray(tasks.id, sent))
      .all();
    const missing = sent.find((id) => !rows.some((row) => row.id === id));
    if (missing !== undefined) notFound("task", missing);
    const parentId = rows[0]!.parentId;
    if (rows.some((row) => row.parentId !== parentId)) {
      badRequest(
        "different_parents",
        "Tasks are reordered among their siblings: send only top-level tasks, or only subtasks of one task.",
      );
    }
    // The tasks they're ordered among, and the order those are listed in now.
    const siblings = parentId === null ? isNull(tasks.parentId) : eq(tasks.parentId, parentId);
    const listed = parentId === null ? SORTS.smart : SORTS.position;

    let positions = positionsOf();
    const shared = tx
      .select({ count: sql<number>`count(*)` })
      .from(tasks)
      .where(and(siblings, inArray(tasks.position, [...positions.values()])))
      .get()!.count;
    // Shared among these tasks, or with others.
    if (new Set(positions.values()).size < from.length || shared > from.length) {
      const all = tx
        .select({ id: tasks.id })
        .from(tasks)
        .where(siblings)
        .orderBy(...listed)
        .all();
      all.forEach(({ id }, index) =>
        tx
          .update(tasks)
          .set({ position: index + 1, ...keepUpdatedAt })
          .where(eq(tasks.id, id))
          .run(),
      );
      positions = positionsOf();
    }

    let free = [...positions.values()].sort((a, b) => a - b);
    if (after !== null) {
      const place = positions.get(after)!;
      tx.update(tasks)
        .set({ position: sql`${tasks.position} + ${ids.length}`, ...keepUpdatedAt })
        .where(and(siblings, gt(tasks.position, place)))
        .run();
      free = ids.map((_, index) => place + 1 + index);
    }
    ids.forEach((id, index) =>
      tx
        .update(tasks)
        .set({ position: free[index], ...keepUpdatedAt })
        .where(eq(tasks.id, id))
        .run(),
    );
  });
}

/**
 * These siblings in the order they're listed in. It's the order they were given (orderTasks) only
 * among tasks with the same priority and due date: those come first.
 */
export function listedOrder(db: DbOrTx, ids: number[]): number[] {
  const isTopLevel = db
    .select({ parentId: tasks.parentId })
    .from(tasks)
    .where(inArray(tasks.id, ids))
    .all()
    .every((task) => task.parentId === null);
  return db
    .select({ id: tasks.id })
    .from(tasks)
    .where(inArray(tasks.id, ids))
    .orderBy(...(isTopLevel ? SORTS.smart : SORTS.position))
    .all()
    .map((task) => task.id);
}

/** One task with everything the task panel shows: checklist, subtasks and history. */
export function getTask(db: DbOrTx, id: number): TaskDetail {
  const rows = selectTasks(db).where(eq(tasks.id, id)).all();
  if (rows.length === 0) notFound("task", id);
  const task = toTasks(db, rows)[0]!;

  const parent = task.parentId
    ? (db
        .select({ id: tasks.id, title: tasks.title })
        .from(tasks)
        .where(eq(tasks.id, task.parentId))
        .get() ?? null)
    : null;
  const checklist = db
    .select()
    .from(checklistItems)
    .where(eq(checklistItems.taskId, id))
    .orderBy(asc(checklistItems.position), asc(checklistItems.id))
    .all();
  const subtaskRows = selectTasks(db)
    .where(eq(tasks.parentId, id))
    .orderBy(asc(tasks.position), asc(tasks.createdAt), asc(tasks.id))
    .all();
  const events = db
    .select({
      id: taskEvents.id,
      taskId: taskEvents.taskId,
      type: taskEvents.type,
      fromStatus: taskEvents.fromStatus,
      toStatus: taskEvents.toStatus,
      field: taskEvents.field,
      fromValue: taskEvents.fromValue,
      toValue: taskEvents.toValue,
      sender: taskEvents.sender,
      createdAt: taskEvents.createdAt,
    })
    .from(taskEvents)
    .where(eq(taskEvents.taskId, id))
    .orderBy(asc(taskEvents.createdAt), asc(taskEvents.id))
    .all();

  const subtasks = toTasks(db, subtaskRows);
  const notes = loadNotesOfTasks(db, [id, ...subtasks.map((subtask) => subtask.id)]);

  return {
    ...task,
    parent,
    agentChat: getAgentChat(db, id),
    notes: notes.get(id)!,
    checklist,
    subtasks: subtasks.map((subtask) => ({ ...subtask, notes: notes.get(subtask.id)! })),
    events,
    timeEntries: listTimeEntries(db, id),
  };
}

/** The highest position among a task's subtasks (0 without any): a new one goes after it. */
function lastPosition(db: DbOrTx, parentId: number): number {
  return db
    .select({ last: sql<number>`coalesce(max(${tasks.position}), 0)` })
    .from(tasks)
    .where(eq(tasks.parentId, parentId))
    .get()!.last;
}

export function requireTaskRow(db: DbOrTx, id: number): TaskRow {
  const row = db.select().from(tasks).where(eq(tasks.id, id)).get();
  if (!row) notFound("task", id);
  return row;
}

// ---------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------

/**
 * The timestamps that change with the status. This is where "the server records the
 * times, the app never asks for them" (docs/spec.md, section 4) happens.
 */
function statusFields(
  from: StatusCategory | null,
  to: StatusRow,
  current: { startedAt: string | null; endedAt: string | null },
  now: string,
) {
  const wasClosed = from !== null && isClosedCategory(from);
  const isClosed = isClosedCategory(to.category);
  return {
    status: to.key,
    statusChangedAt: now,
    // Set the first time the task is started, then kept.
    startedAt: current.startedAt ?? (to.category === "in_progress" ? now : null),
    // Set when the task closes; moving between done and cancelled keeps the first end time.
    endedAt: isClosed ? (wasClosed && current.endedAt ? current.endedAt : now) : null,
  };
}

type Assignment = { clientId: number | null; projectId: number | null };

/**
 * Works out a task's client and project from what was sent, and checks they fit together:
 * a task's project must belong to the task's client.
 */
function resolveAssignment(
  db: DbOrTx,
  current: Assignment,
  input: { clientId?: number | null; projectId?: number | null },
): Assignment {
  let clientId = input.clientId !== undefined ? input.clientId : current.clientId;
  const projectId = input.projectId !== undefined ? input.projectId : current.projectId;

  if (input.clientId != null && input.clientId !== current.clientId) {
    requireActiveClient(db, input.clientId);
  }

  if (input.projectId != null && input.projectId !== current.projectId) {
    // A newly chosen project decides the client, unless a client was sent too.
    const project = requireActiveProject(db, input.projectId);
    if (input.clientId === undefined) clientId = project.clientId;
    else if (input.clientId !== project.clientId) mismatch();
  } else if (projectId != null && clientId !== current.clientId) {
    // The client changed but the project didn't: it must still be that client's project.
    const project = db.select().from(projects).where(eq(projects.id, projectId)).get();
    if (project && project.clientId !== clientId) mismatch();
  }
  return { clientId, projectId };
}

function mismatch(): never {
  badRequest(
    "project_client_mismatch",
    "The project belongs to a different client. Send projectId: null to clear it, or pick one of this client's projects.",
  );
}

/** Subtasks are one level deep: a parent must be a top-level task, and a parent can't become a subtask. */
function requireParent(db: DbOrTx, parentId: number, taskId: number | null): TaskRow {
  const parent = db.select().from(tasks).where(eq(tasks.id, parentId)).get();
  if (!parent) badRequest("parent_not_found", `Task ${parentId} does not exist`);
  if (parent.parentId !== null) {
    badRequest(
      "invalid_parent",
      "Subtasks can't have subtasks: pick a top-level task as the parent.",
    );
  }
  if (taskId !== null) {
    if (parentId === taskId) badRequest("invalid_parent", "A task can't be its own parent.");
    const child = db.select({ id: tasks.id }).from(tasks).where(eq(tasks.parentId, taskId)).get();
    if (child) {
      badRequest(
        "invalid_parent",
        "This task has subtasks of its own, so it can't become a subtask.",
      );
    }
  }
  return parent;
}

/**
 * Sets a task's tags from a list of names. Links to deleted tags are kept, so restoring a
 * tag puts it back on the tasks that had it.
 */
function setTaskTags(
  db: DbOrTx,
  taskId: number,
  names: string[],
): { added: string[]; removed: string[] } {
  const before = activeTagNames(db, taskId);
  const activeTagIds = db.select({ id: tags.id }).from(tags).where(isNull(tags.deletedAt));
  db.delete(taskTags)
    .where(and(eq(taskTags.taskId, taskId), inArray(taskTags.tagId, activeTagIds)))
    .run();
  const tagIds = resolveTagIds(db, names);
  if (tagIds.length > 0) {
    db.insert(taskTags)
      .values(tagIds.map((tagId) => ({ taskId, tagId })))
      .onConflictDoNothing()
      .run();
  }
  const after = activeTagNames(db, taskId);
  return {
    added: after.filter((name) => !before.includes(name)),
    removed: before.filter((name) => !after.includes(name)),
  };
}

function activeTagNames(db: DbOrTx, taskId: number): string[] {
  return db
    .select({ name: tags.name })
    .from(taskTags)
    .innerJoin(tags, eq(tags.id, taskTags.tagId))
    .where(and(eq(taskTags.taskId, taskId), isNull(tags.deletedAt)))
    .all()
    .map((row) => row.name);
}

// ---------------------------------------------------------------------------
// Writing
// ---------------------------------------------------------------------------

/** How far in the past an alert time may be, to allow for clocks that are a little apart. */
const ALERT_GRACE_MS = 60_000;

/**
 * An alert can't be set in the past: it would have nothing left to remind you of, and would pop
 * up at once. The web app's picker blocks this too; this rule covers every other tool. Sending
 * an alert time that's already stored is fine, so an alert that has passed can stay as it is.
 */
function checkAlertTime(remindAt: string | null | undefined, current: string | null): void {
  if (!remindAt) return;
  const utc = toUtc(remindAt);
  if (utc === current || new Date(utc).getTime() >= Date.now() - ALERT_GRACE_MS) return;
  badRequest(
    "alert_in_past",
    `The alert time ${remindAt} has already passed. An alert can only be set from now on.`,
  );
}

export function createTask(db: Db, input: TaskCreate): TaskDetail {
  checkAlertTime(input.remindAt, null);
  const id = db.transaction((tx) => {
    const now = nowIso();
    const parent = input.parentId != null ? requireParent(tx, input.parentId, null) : null;

    // A subtask starts with its parent's client and project, unless they were sent.
    const inherit = parent && input.clientId === undefined && input.projectId === undefined;
    const { clientId, projectId } = inherit
      ? { clientId: parent.clientId, projectId: parent.projectId }
      : resolveAssignment(tx, { clientId: null, projectId: null }, input);

    const status = input.status ? requireActiveStatus(tx, input.status) : defaultStatus(tx, "todo");
    const row = tx
      .insert(tasks)
      .values({
        // A subtask goes after its siblings, a top-level task at the top of its place (0).
        position: parent ? lastPosition(tx, parent.id) + 1 : 0,
        title: input.title,
        priority: input.priority ?? "none",
        clientId,
        projectId,
        parentId: input.parentId ?? null,
        dueDate: input.dueDate ?? null,
        remindAt: toUtc(input.remindAt) ?? null,
        externalId: blankToNull(input.externalId) ?? null,
        externalUrl: input.externalUrl ?? null,
        agentAllowed: input.agentAllowed ?? false,
        ...statusFields(null, status, { startedAt: null, endedAt: null }, now),
        createdAt: now,
        updatedAt: now,
      })
      .returning({ id: tasks.id })
      .get();

    recordTaskEvent(tx, { taskId: row.id, type: "created", toStatus: status.key, createdAt: now });
    if (input.myDay) putOnMyDay(tx, row.id);
    if (parent) {
      recordTaskEvent(tx, {
        taskId: parent.id,
        type: "subtask_added",
        toValue: input.title,
        createdAt: now,
      });
    }
    // Tags, checklist steps and notes sent with a new task are part of "Created", not changes.
    if (input.tags?.length) setTaskTags(tx, row.id, input.tags);
    if (input.checklist?.length) {
      tx.insert(checklistItems)
        .values(
          input.checklist.map((text, index) => ({ taskId: row.id, text, position: index + 1 })),
        )
        .run();
    }
    input.notes?.forEach((note, index) => {
      const { id: noteId } = tx
        .insert(taskNotes)
        .values({
          taskId: row.id,
          label: note.label,
          position: index + 1,
          createdAt: now,
          updatedAt: now,
        })
        .returning({ id: taskNotes.id })
        .get();
      tx.insert(taskNoteEntries)
        .values({ noteId, body: note.body, createdAt: now, updatedAt: now })
        .run();
    });
    return row.id;
  });
  return getTask(db, id);
}

type TaskDates = Pick<
  TaskRow,
  "status" | "createdAt" | "startedAt" | "endedAt" | "statusChangedAt"
>;

/** How far in the future a corrected date may be, to allow for clocks that are a little apart. */
const DATE_GRACE_MS = 60_000;

/**
 * Applies corrected dates (createdAt, startedAt, endedAt) on top of `before`, the task's dates
 * once any status change in the same request is done. Returns the new dates and the corrections
 * for the history. Refuses dates in the future, or out of order.
 *
 * The moment of the last status change (statusChangedAt, which the stuck rule uses) moves along
 * when it was the corrected date: the end of a closed task, the start of a task that hasn't
 * changed status since, or the creation of a task that never changed status.
 */
function correctDates(before: TaskDates, category: StatusCategory, input: TaskUpdate) {
  const after = { ...before };
  const changes: { field: TaskDateField; from: string | null; to: string | null }[] = [];

  for (const field of TASK_DATE_FIELDS) {
    const sent = input[field];
    if (sent === undefined) continue;
    const value = toUtc(sent);
    if (value !== null && new Date(value).getTime() > Date.now() + DATE_GRACE_MS) {
      badRequest("date_in_future", `${TASK_DATE_LABELS[field]} date ${sent} is in the future.`);
    }
    if (value === before[field]) continue;
    changes.push({ field, from: before[field], to: value });
    (after as Record<TaskDateField, string | null>)[field] = value;
  }
  if (changes.length === 0) return { dates: after, changes };

  const closed = isClosedCategory(category);
  if (changes.some((change) => change.field === "endedAt") && !(closed && after.endedAt)) {
    badRequest(
      "ended_at_not_allowed",
      "Only a done or cancelled task has an end date, and it can't be cleared. Send status with it to close the task.",
    );
  }
  if (category === "in_progress" && after.startedAt === null) {
    badRequest("started_at_required", "A task in progress has a start date. It can't be cleared.");
  }
  // Compared to the second: the pickers don't show milliseconds, so a start picked at the
  // second the task was created mustn't count as before it.
  const order = [after.createdAt, after.startedAt, after.endedAt]
    .filter((date) => date !== null)
    .map((date) => date.slice(0, 19));
  if (order.some((date, i) => i > 0 && date < order[i - 1]!)) {
    badRequest(
      "dates_out_of_order",
      "A task's dates go in order: created, then started, then ended.",
    );
  }

  // Which date the last status change happened at, if any.
  const statusDate: TaskDateField | null =
    closed && before.statusChangedAt === before.endedAt
      ? "endedAt"
      : before.statusChangedAt === before.startedAt
        ? "startedAt"
        : before.statusChangedAt === before.createdAt
          ? "createdAt"
          : null;
  const moved = changes.find((change) => change.field === statusDate);
  if (moved?.to) after.statusChangedAt = moved.to;

  return { dates: after, changes };
}

export function updateTask(db: Db, id: number, input: TaskUpdate): TaskDetail {
  db.transaction((tx) => {
    const existing = requireTaskRow(tx, id);
    const now = nowIso();
    checkAlertTime(input.remindAt, existing.remindAt);

    if (input.parentId != null && input.parentId !== existing.parentId) {
      requireParent(tx, input.parentId, id);
    }
    const { clientId, projectId } = resolveAssignment(tx, existing, input);
    const current = findStatus(tx, existing.status)!;
    const statusChanged = input.status !== undefined && input.status !== existing.status;
    const target = statusChanged ? requireActiveStatus(tx, input.status!) : current;
    // The status change first, then any corrected dates on top of it.
    const afterStatus = statusChanged
      ? statusFields(current.category, target, existing, now)
      : existing;
    const { dates, changes } = correctDates(
      {
        status: afterStatus.status,
        createdAt: existing.createdAt,
        startedAt: afterStatus.startedAt,
        endedAt: afterStatus.endedAt,
        statusChangedAt: afterStatus.statusChangedAt,
      },
      target.category,
      input,
    );

    tx.update(tasks)
      .set({
        // Fields left undefined are not sent to the database, so they keep their value.
        title: input.title,
        priority: input.priority,
        parentId: input.parentId,
        dueDate: input.dueDate,
        remindAt: toUtc(input.remindAt),
        externalId: blankToNull(input.externalId),
        externalUrl: input.externalUrl,
        // Made a subtask of another task, it goes after that task's subtasks.
        position:
          input.position ??
          (input.parentId != null && input.parentId !== existing.parentId
            ? lastPosition(tx, input.parentId) + 1
            : undefined),
        agentAllowed: input.agentAllowed,
        clientId,
        projectId,
        ...dates,
        updatedAt: now,
      })
      .where(eq(tasks.id, id))
      .run();

    const record = (values: Omit<TaskEventValues, "taskId" | "createdAt">) =>
      recordTaskEvent(tx, { taskId: id, createdAt: now, ...values });
    if (statusChanged) {
      record({ type: "status_changed", fromStatus: existing.status, toStatus: input.status });
      if (isClosedCategory(target.category)) stopTimerOfClosedTask(tx, id, now);
      else if (isClosedCategory(current.category)) reopenedTask(tx, id, existing.endedAt);
    }
    // After the status, so a task reopened and put on My day in one request ends up there.
    if (input.myDay === true) putOnMyDay(tx, id);
    else if (input.myDay === false) takeOffMyDay(tx, id);
    for (const change of changes) {
      record({
        type: "date_changed",
        field: change.field,
        fromValue: change.from,
        toValue: change.to,
      });
    }
    for (const change of fieldChanges(tx, existing, { ...input, clientId, projectId })) {
      record({ type: "field_changed", ...change });
    }
    if (input.parentId != null && input.parentId !== existing.parentId) {
      recordTaskEvent(tx, {
        taskId: input.parentId,
        type: "subtask_added",
        toValue: input.title ?? existing.title,
        createdAt: now,
      });
    }
    if (input.tags !== undefined) {
      const { added, removed } = setTaskTags(tx, id, input.tags);
      for (const name of added) record({ type: "tag_added", toValue: name });
      for (const name of removed) record({ type: "tag_removed", fromValue: name });
    }
    if (input.closeOpenSubtasks) closeOpenSubtasks(tx, id, target, now);
  });
  return getTask(db, id);
}

/**
 * Gives a closed task's open subtasks its status (a done or cancelled one), each with a history
 * entry, so closing a task can close the work under it in one go.
 */
function closeOpenSubtasks(tx: DbOrTx, parentId: number, status: StatusRow, now: string): void {
  if (!isClosedCategory(status.category)) {
    badRequest(
      "subtasks_need_closed_task",
      "Subtasks can only be closed with their task. Send a done or cancelled status with closeOpenSubtasks.",
    );
  }
  const open = tx
    .select({ id: tasks.id })
    .from(tasks)
    .where(and(eq(tasks.parentId, parentId), statusIn(OPEN_STATUS_CATEGORIES)))
    .all();
  for (const subtask of open) moveTaskToStatus(tx, subtask.id, status, now);
}

/**
 * Moves one task to another status, with the dates that go with it and an entry in its history.
 * Also used when a status is retired and its tasks move to another one.
 */
export function moveTaskToStatus(tx: DbOrTx, taskId: number, to: StatusRow, now: string): void {
  const task = requireTaskRow(tx, taskId);
  if (task.status === to.key) return;
  const from = findStatus(tx, task.status)!;
  tx.update(tasks)
    .set({ ...statusFields(from.category, to, task, now), updatedAt: now })
    .where(eq(tasks.id, taskId))
    .run();
  recordTaskEvent(tx, {
    taskId,
    type: "status_changed",
    fromStatus: task.status,
    toStatus: to.key,
    createdAt: now,
  });
  if (isClosedCategory(to.category)) stopTimerOfClosedTask(tx, taskId, now);
  else if (isClosedCategory(from.category)) reopenedTask(tx, taskId, task.endedAt);
}

type FieldChange = Pick<TaskEventValues, "field" | "fromValue" | "toValue">;

/**
 * The fields an update changes, for the task's history: values as they're stored, except the
 * client, project and parent, which are recorded by name, as they were at the time.
 */
function fieldChanges(
  tx: DbOrTx,
  before: TaskRow,
  after: TaskUpdate & { clientId: number | null; projectId: number | null },
): FieldChange[] {
  const result: FieldChange[] = [];
  const add = (field: TaskChangeField, from: string | null, to: string | null) => {
    if (from !== to) result.push({ field, fromValue: from, toValue: to });
  };
  const name = (table: typeof clients | typeof projects, id: number | null) =>
    id === null
      ? null
      : (tx.select({ name: table.name }).from(table).where(eq(table.id, id)).get()?.name ??
        `#${id}`);
  const title = (id: number | null) =>
    id === null
      ? null
      : (tx.select({ title: tasks.title }).from(tasks).where(eq(tasks.id, id)).get()?.title ??
        `#${id}`);

  if (after.title !== undefined) add("title", before.title, after.title);
  if (after.priority !== undefined) add("priority", before.priority, after.priority);
  if (after.dueDate !== undefined) add("dueDate", before.dueDate, after.dueDate);
  if (after.remindAt !== undefined) add("remindAt", before.remindAt, toUtc(after.remindAt) ?? null);
  if (after.clientId !== before.clientId) {
    add("client", name(clients, before.clientId), name(clients, after.clientId));
  }
  if (after.projectId !== before.projectId) {
    add("project", name(projects, before.projectId), name(projects, after.projectId));
  }
  if (after.parentId !== undefined && after.parentId !== before.parentId) {
    add("parent", title(before.parentId), title(after.parentId));
  }
  if (after.externalUrl !== undefined) {
    add("externalUrl", before.externalUrl, after.externalUrl || null);
  }
  if (after.agentAllowed !== undefined) {
    add("agentAllowed", String(before.agentAllowed), String(after.agentAllowed));
  }
  return result;
}

/** Records that a task changed without touching its fields, e.g. when its checklist changes. */
export function touchTask(db: DbOrTx, id: number): void {
  db.update(tasks).set({ updatedAt: nowIso() }).where(eq(tasks.id, id)).run();
}

/**
 * Removes a cancelled task for good (#76), with its notes, checklist, history and subtasks, which
 * must be cancelled too. Nothing else in the app is removed like this: it's for tasks that should
 * never have been there, such as tests. A subtask leaves a line in its parent's history.
 */
export function deleteTaskPermanently(db: Db, id: number): void {
  const removed = db.transaction((tx) => {
    const task = getTask(tx, id);
    if (task.statusCategory !== "cancelled") {
      badRequest(
        "task_not_cancelled",
        "Only a cancelled task can be deleted permanently. Cancel it first.",
      );
    }
    const open = task.subtasks.filter((subtask) => subtask.statusCategory !== "cancelled");
    if (open.length > 0) {
      badRequest(
        "subtasks_not_cancelled",
        `Its subtasks are deleted with it, so they must be cancelled too: ${open.map((subtask) => `#${subtask.id}`).join(", ")} isn't.`,
      );
    }
    if (task.parentId !== null) {
      touchTask(tx, task.parentId);
      recordTaskEvent(tx, {
        taskId: task.parentId,
        type: "subtask_deleted",
        fromValue: task.title,
        createdAt: nowIso(),
      });
    }
    // Notes, entries, checklist, tags, history, notifications and subtasks go with it (on delete
    // cascade).
    tx.delete(tasks).where(eq(tasks.id, id)).run();
    return task;
  });
  const subtasks = removed.subtasks.length;
  const withSubtasks = subtasks > 0 ? `, with ${subtasks} subtask${subtasks === 1 ? "" : "s"}` : "";
  logChangeOf("task", `#${id} "${removed.title}"`, `Deleted permanently${withSubtasks}`);
}
