# Personal Work Hub: specification

Status: agreed in step 1, open questions answered on 2026-11-29.

## 1. Purpose

One place to keep track of all my work, replacing the macOS Reminders app:

- a **task list** that remembers when each task was created, started and ended, so nothing gets lost;
- **clients** and **projects**, each with an optional **passport** (domain, how to work with them, useful details);
- a **dashboard** showing where my work goes: Netivo, my own clients, or internal work.

It runs locally in the browser, works on macOS, Windows and Linux, and is built so it can move to a server later and talk to other tools through its API.

## 2. Scope

### In version 1

- Client groups, clients, projects and passports
- Tasks with status, priority, due date, alert time, named notes, checklist, subtasks, tags and a link to the CRM
- Automatic timestamps, which can be corrected, and a history of every change to a task, also written to the server log
- Browser notifications for alerts, and flags on tasks that look stuck
- Dashboard with charts
- A documented JSON API that the web app itself uses
- Time tracking: a start/stop timer per task, time entries with a note, time added by hand
- A terminal window with claude, and agent guidelines, so an agent can work on tasks marked for it

### Later (not in version 1)

- A menu bar widget showing the latest tasks and their timers
- An MCP server, so AI assistants can read and create tasks
- Integrations: Netivo's CRM (possibly built on Open Mercato), Reminders import/export, the website optimization app
- Hosting on a server, with logins and separate profiles

### Not planned

- Deleting data. Nothing is removed by mistake: clients, projects, groups and tags are marked as deleted and can be restored, and tasks are cancelled instead. Only what should never have been there (a test task, a scratch note) can then be deleted permanently: a cancelled task, a deleted note or entry, or a deleted client with its projects and cancelled tasks. See section 7.
- Storing passwords or other secrets in passports. Keep those in a password manager and put a note in the passport saying where to find them.

## 3. Concepts

| Term               | Meaning                                                                                                                                                                                                                                                                |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Group**          | Where work comes from: Netivo, My clients, Internal. Editable; another contractor can become a new group. Every client belongs to at most one group. Each group has a colour, used for it everywhere, including the dashboard's charts.                                |
| **Client**         | A company or person I work for, or myself. Every group has a **built-in client** for work for the group itself, such as "Netivo (internal)", holding internal Netivo projects such as website optimization or backups.                                                 |
| **Project**        | Something done for one client: a website, a retainer, an internal effort. Optional: a task can belong to a client without a project.                                                                                                                                   |
| **Passport**       | Information about a client or project: domain, guidelines (how to work with them, in Markdown), and any number of custom fields such as "Hosting: OVH" or "CMS: WordPress". Every part is optional. A project's passport adds to its client's passport.                |
| **Task**           | One thing to do. Has a status, a priority, optional client and project, due date, alert time, notes, checklist, subtasks and tags.                                                                                                                                     |
| **Note**           | A named part of a task's notes ("Findings", "What the client said"), with its own entries. Each entry is dated when it's written.                                                                                                                                      |
| **Subtask**        | A full task (its own status, notes and timestamps) that belongs to a parent task. One level deep.                                                                                                                                                                      |
| **Checklist item** | A quick step inside a task. Only text and done/not done.                                                                                                                                                                                                               |
| **Tag**            | A free label on tasks, for anything groups and projects don't cover ("waiting for content", "SEO").                                                                                                                                                                    |
| **Agent flag**     | A mark on a task that an AI agent may pick it up and work on it. Off unless switched on, task by task.                                                                                                                                                                 |
| **Time entry**     | A stretch of work on a task, with its start, end and a short note ("Part 1: the task object"). A task's time is its entries added up. Started and stopped with the timer, or entered by hand afterwards.                                                               |
| **Status**         | Where a task stands: To do, In progress, Waiting, Done and Cancelled, plus any added in Settings ("In review", "Invoiced"). Each status has a **kind**, one of those five, and the app only looks at the kind: Done and Cancelled close a task, In progress starts it. |
| **Stuck task**     | A task that has stayed for 14 days (changeable in Settings) in a status that counts as stuck, without changing status. In progress and Waiting count unless changed in Settings.                                                                                       |

## 4. Task lifecycle

```
            start              finish
  To do  ────────▶ In progress ────────▶ Done
    │                 ▲   │
    │                 │   ▼
    │              Waiting (on someone else)
    │
    └──────────────▶ Cancelled (closed, not counted as done)
```

Any status can move to any other; the diagram shows the usual path, with the five built-in statuses.

Settings can add more statuses, rename, recolour and reorder them, and retire one that isn't needed any more. Each status belongs to a kind, and the rules below follow the kind: a task moved to "In review" (kind In progress) gets its start date, one moved to "Invoiced" (kind Done) gets its end date. Each kind has a **default status**, which the done circle, _Reopen_, _Cancel task_ and a new task use. A status that has been used can't change its kind, so history keeps its meaning. A status in use can only be retired by moving its tasks to another one, and the last status of a kind can't be retired.

The server records the times; the app never asks for them, but they can be corrected afterwards (see below):

| Field             | Set when                                                                            |
| ----------------- | ----------------------------------------------------------------------------------- |
| `createdAt`       | The task is created.                                                                |
| `statusChangedAt` | Every status change. Used to find stuck tasks.                                      |
| `startedAt`       | The task first moves to an In progress status. Kept if it later goes back to To do. |
| `endedAt`         | The task moves to a Done or Cancelled status. Cleared if it's reopened.             |

Every status change is also saved as a **task event** (from, to, when), so the full history stays visible, even when a task was reopened. So is every other change to a task: its title, priority, due date, alert, client, project, parent, CRM link and agent flag (before and after), tags added or removed, subtasks added, notes added, renamed, deleted or restored, note entries added, edited, deleted or restored, and checklist steps added, edited, ticked, unticked or removed. Moving a note or a checklist step isn't recorded, and neither are the tags, steps and notes a new task starts with. A client, project or parent is recorded by name, as it was at the time. Each event is also written to the server log, always (not only in debug), with who made it, for example `Task     #24 "Fix the header": Status changed from To do to Waiting (by the app)` (section 7, Server log).

The created, started and ended dates can be corrected, for a task added after it was started or finished. Each correction is saved as a task event too (which date, from, to). The rules:

- The dates stay in order: created, then started, then ended. None can be in the future.
- The end date can only be changed on a Done or Cancelled task (error `ended_at_not_allowed`). An In progress task keeps a start date (`started_at_required`).
- `statusChangedAt` follows a corrected date when that date was the last status change, so the Stuck view counts from the corrected start.

## 5. Data model

Implemented in [`server/src/db/schema.ts`](../server/src/db/schema.ts). All ids are integers that are never reused. Timestamps are ISO 8601 in UTC. Rows are never deleted by the app (see section 7), so tasks always keep their client and project.

| Table               | Main columns                                                                                                                     | Notes                                                                                                 |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `client_groups`     | name, color, position, deletedAt                                                                                                 | Starts with Netivo, My clients, Internal.                                                             |
| `clients`           | name, group, builtIn, domain, guidelines, deletedAt                                                                              | Clients of a deleted group show as ungrouped. One built-in per group.                                 |
| `projects`          | client, name, domain, guidelines, deletedAt                                                                                      | A deleted client hides its projects too.                                                              |
| `passport_fields`   | client _or_ project, label, value, position                                                                                      | Belongs to exactly one client or one project.                                                         |
| `task_statuses`     | key, label, color, category (kind), position, isDefault, countsForStuck, deletedAt                                               | Starts with the five built-in statuses. Retired ones keep their row.                                  |
| `tasks`             | title, status, priority, client, project, parent, dueDate, remindAt, externalId, externalUrl, agentAllowed, position, timestamps | Subtasks have a parent. `status` is a status's key. Never deleted, only cancelled.                    |
| `task_events`       | task, type, fromStatus, toStatus, field, fromValue, toValue, sender, createdAt                                                   | The history of a task: every change (statuses by key), and who made it. Also written to the log.      |
| `task_notes`        | task, label, position, deletedAt                                                                                                 | A task's named notes. Until 0.3.0 a task had one `notes` text.                                        |
| `task_note_entries` | note, body (Markdown), createdAt, updatedAt, deletedAt                                                                           | An edited entry keeps its createdAt.                                                                  |
| `checklist_items`   | task, text, done, doneAt, position                                                                                               |                                                                                                       |
| `time_entries`      | task, startedAt, endedAt, note, agent, deletedAt, timestamps                                                                     | A running timer has no end; at most one per task. `agent` names the agent that tracked it.            |
| `tags`, `task_tags` | name, color, position, deletedAt                                                                                                 | Many tags per task, in the order set in Settings. A deleted tag disappears from tasks until restored. |
| `settings`          | stuckAfterDays, logRetentionDays, backupRetentionDays, terminalEnabled, agentGuidelines                                          | One row, created by the migration. The app only updates it.                                           |
| `notifications`     | kind (alert, deleted, error), title, message, task, remindAt, undoPath, createdAt, poppedUpAt, readAt, undoneAt                  | What the bell lists. A log: rows are added and marked, never deleted.                                 |

Rules the API enforces:

- When a task has a project, its client is that project's client.
- Subtasks are one level deep, and inherit the parent's client and project unless set.
- Closing a task doesn't close its subtasks by itself. The web app asks whether to close the open ones too (the API's `closeOpenSubtasks`). A subtask is listed under its parent, or on its own when the parent isn't in the view, so it can't get lost: an open subtask of a closed task in _Open_, a done subtask of a task still open in _Done_.
- A task can only be moved to a client or project that isn't deleted.
- Group and tag names are unique, ignoring upper and lower case. Creating one with the name of a deleted one restores it.
- Every group has one built-in client, made with the group and named after it: "Netivo (internal)", or just the group's name when that already says internal ("Internal"). Renaming the group renames it. Its own name and group can't be changed (error `built_in_client`). Deleting the group deletes it too, and restoring the group brings it back, unless it had been deleted on its own before. When the built-in clients came (migration 0006), a client already named like its group, such as a "Netivo" client in the Netivo group, became that group's built-in client.
- A colour is one of 13 ready-made names (`blue`, `teal`...), which come with a light and a dark shade, or any colour as hex (`#3a7bd5`), stored in lowercase.
- A task has at most one running timer; a time entry ends after it starts, and not in the future. Closing a task (a done or cancelled status) stops its timer.
- `dueDate` is a calendar date (`2026-12-01`) with no time zone; `remindAt` is an exact moment.

## 6. Screens

Text that can be edited in place (a task's title, a note's label, a client's or project's name, the names in Settings, checklist steps) has a thin, light, slightly rounded border that gets a little darker when the pointer is over it (no background), a small pencil at its end, and an outline in the app's colour while you type in it. Long text, such as a long checklist step, wraps onto more lines rather than being cut off.

- **Tasks** (home): a _New task_ button (a floating + on phones) at the top; a search box and a _Filters_ button (with the number in use) that opens a pop-up with groups, clients, projects, tags (any or all of them) and priorities, several of each; the filters in use show as chips under the search, each with an ×, and _Clear all_; filters and search are kept in the address, so a reload or a link keeps them (the Tasks item in the menu clears them). The search box (each word has to match the task's number, title, client, project, tags, status, priority, CRM link, due date or alert, or a note; dates as stored, `2026-12-15`, or written `15.12`, `15 Dec`); views for _Open_, _Today_ (due today or overdue), _Next 7 days_, _Stuck_, _Done_ (latest first), _Cancelled_ (latest first) and _All_. A cancelled task isn't done: it's only in the _Cancelled_ view, and a parent's subtask count (`2/3 subtasks`) leaves it out. Each task takes two lines: its number and title (`#73 – Fix the header`), then its client and project, due date, alert time, checklist and subtask progress, the time tracked, an _Agent_ mark when an agent may do it, and tags (clicking one lists the tasks with that tag). The list is split into sections by priority (the default), due date, client, project or status, or not at all (_Group by_, remembered by the browser), and each section's header folds it away. A task with subtasks has an arrow that shows them under it, in the panel's order. A parent sorts with its most urgent open subtask, and says so ("Subtask: High"). Within a priority, tasks are sorted by due date (none last), then by the order set by dragging, then newest first. A task is dragged to another place from anywhere on its row (with a mouse once it has moved a few pixels, so a click still opens it; on a phone after a press and hold, so a swipe still scrolls; or with the keyboard: Tab to the row, then Space and the arrow keys). A row lights up with a faint tint under the pointer, unlike the grey band of subtasks shown under their parent, but only among the tasks with the same priority and due date: dropped beyond them, it stops at the edge and says why. The order is kept for every list, a list showing only some tasks doesn't move the others, and a new task starts at the top of its place. _Done_ and _Cancelled_ can't be reordered (latest first), nor subtasks listed on their own (they keep their parent's order). A task's subtasks, shown under it or in its panel, are dragged the same way among themselves, freely (nothing else sorts them). Each open task has a button on the right to start its timer (shown when the pointer is over the row, always on a phone); while it runs, the button shows the time so far, and stopping it asks what was done, for the entry's note. Clicking a task opens a side panel. On a wide window (from 1,400 px) it sits beside the page, which stays usable: clicking another task shows that one in the panel, its left edge is dragged to make it wider or narrower (420 to 900 px, never so wide that the page gets narrower than 520 px; remembered by the browser, a double-click goes back to 560 px), and the × or Escape closes it. On a narrower window it opens over the page. The panel has its number, title and status in its header (which stays in view; a subtask opened from its parent's panel has a back arrow, and closing it goes back to the parent's panel rather than the list), then sections that fold under their titles, each remembered by the browser: _Details_ (client, project, priority, due date, alert, tags, CRM link and the agent switch; folded, one line sums them up), _Subtasks_, _Checklist_, _Notes_ (each note's entries parted by thin lines, long ones shortened with a _Show more_ button on that line, _Expand all_ shows them in full), _Time_ (the timer, the total, its subtasks' time, and the latest 5 entries with their notes, which can be corrected or deleted, and time added by hand: the day and its 24-hour times on one row, the note under them; the day shows as DD-MM-YYYY and is picked on three reels, day, month and year, with Yesterday and Today a click away; a new entry starts at the hour you're in, from its full hour to now, or the whole hour before in an hour's first quarter, since time can't end in the future) and _History_ (a timeline of the latest 5 changes, and the rest on request), and at the bottom its dates (created, started, ended, in its status since; they can be corrected). The folded Details line shows the client and project in bold, as links to their pages, then the due date, alert, tags (each a link to the list filtered by it), CRM link and agent mark set apart by thin lines, and the priority at the right. Above it, **quick links**: the domain of the task's project and client, and each of their passport details that is a web address (`http(s)://` or `www.`), as small buttons that open in a new tab, the project's first and each address once. Lists in a set order are reordered by dragging their grip, the same way everywhere: groups and tags in Settings, a task's checklist steps and notes, and a passport's details while editing it (task statuses and task lists too, see above). Text edited in place shows a small pencil at its end.
- **New task**: the side panel with a title (required), a status (the default To do status unless changed), client and project, priority, due date, alert, tags, CRM link, the _An agent can do this_ switch (on unless switched off), notes (a _Description_ to start with, and _Add a note_ for more; one left empty isn't added) and checklist. Nothing is saved until _Add task_; then the panel shows the new task, where subtasks and more notes can be added. A task's panel adds subtasks the same way (_Add subtask_): the panel starts with the parent's client and project, and after _Add subtask_ it goes back to the parent. Every new task, everywhere, goes through this panel. On a client's or project's page the new task belongs to it, and on the Tasks page it takes the client and project picked in the filters, when just one of each is picked.
- **Clients**: clients grouped by group, each group's built-in client first, framed in the group's colour. Buttons for a new client and a new group (name and colour), and a link to Settings to rename, reorder or delete groups. The New client form can also create a group on the way ("+ New group" in its group list). A client page shows its passport, its projects and its tasks; _Delete client_ asks first; a built-in client's name and group can't be edited there. A project page shows the project's passport, its client's passport, and its tasks.
- **Dashboard**: see section 9.
- **Terminal** (a module, on unless switched off): a button in the top bar, between the colour scheme switch and the bell, opens a floating window with terminals that run `claude` (`TERMINAL_COMMAND` in `.env` changes the command, `TERMINAL_FOLDER` the usual folder). Nothing starts by itself: the window first asks where to start a new chat (the app's folder, a folder used before, or any path typed in), which other folders claude may reach (`--add-dir`), or which earlier chat in that folder to resume instead. The **New chat** button asks the same. Several can be open, one per claude chat; the list beside them shows the open ones, with their folder when it isn't the usual one, and the earlier claude chats in the folder of the terminal shown, newest first. The window can be moved, resized from any edge or corner, and hidden, or popped out into a browser window of its own (the `/terminal` page, without the app around it), to put anywhere, such as on another screen; while it's out, the top bar's button brings that window to the front, and the window's own button puts the terminal back into the app. The app's tabs and that window keep each other informed over a `BroadcastChannel`, so this holds after either reloads. The terminals keep running while it's hidden and while the server restarts, and close when the app stops. The button has a green dot while terminals run.
- **Settings**, in three tabs (the open one is in the address, `?tab=tasks`): **Clients**: groups. **Tasks**: task statuses, in a section per kind (add one with its kind, rename, recolour, drag to reorder or into another kind's section, pick each kind's default, choose which count as stuck, delete; an "i" by the title explains the icons and the kinds), the number of days before a task counts as stuck (14 unless changed), and tags. **App**: the **Look** (Classic, or Liquid Glass: see-through frosted panels over a soft coloured background, Apple's blue and pill-shaped buttons; plus light, dark or like the system; both kept in this browser's localStorage, so each computer keeps its own), the **Morning summary** (on or off in this browser, and _Show it now_; section 8), notifications (turn them on, send a test one), **Modules** (parts of the app that can be switched off: for now the terminal), **Backups** (where the copies are, the latest ones, _Back up now_, how many days to keep them, 14 unless changed, and how to restore one; section 10), the server log (how many days of log files to keep, 14 unless changed, and a switch for debug entries until the server restarts; section 7, Server log), a button to the **Change log**, and the **Agent guidelines** (how claude works on a task, for every client, in Markdown: only on tasks marked for an agent, using the API (where its description is, the calls needed most, a User-Agent that names the agent and its task), shown formatted, edited as text, and the app's built-in text until changed, with a button to go back to it; the `work-hub-task` skill in `.claude/skills` loads them before a task, and a client's or project's guidelines override them). A group's or tag's colour is picked from the ready-made swatches, or with a colour picker or a hex code under them.
- **Change log** (`/settings/changes`): every change to a task, newest first, a page at a time (25, 50, 100 or 200 per page): when, the task (clicking it opens it), the type of change (Created, Status, Details, Tags, Subtasks, Notes, Checklist, Time), the change in words, and who made it (the app, an agent by the name in its User-Agent, or another program such as curl; _Not recorded_ for the server itself and for changes from before 0.21.0). Filtered by days, type and who made it; the filters are in the address.

## 7. API

Everything the web app does goes through the API, so any other tool can do the same.

- JSON over HTTP under `/api`, following REST conventions: `GET /api/tasks`, `POST /api/tasks`, `GET /api/tasks/12`, `PATCH /api/tasks/12`.
- Described with **OpenAPI 3.1** at `/api/openapi.json`, browsable and testable at `/api/docs`. The description is generated from the same Zod schemas that validate requests, so it can't fall out of date.
- Errors always look like `{ "error": { "code": "not_found", "message": "…", "details": … } }`. Invalid input answers `400` with `code: "validation_failed"` and a list of problems.
- Tasks carry `externalId` and `externalUrl`, so an integration can find the task it created earlier.

- Resources: `groups`, `clients`, `projects`, `tags`, `task-statuses`, `tasks`, `checklist-items`, `task-notes` and `task-note-entries`. A client's or project's custom passport fields travel inside it as one list, replaced as a whole when saved. A task comes with its tags, and `GET /api/tasks/{id}` adds its notes (with their entries), checklist, subtasks (each with its notes) and history. A task's notes can also be read on their own with `GET /api/tasks/{id}/notes` (`?includeDeleted=true` adds deleted ones), and one note with `GET /api/task-notes/{id}`. A note is added with `POST /api/tasks/{id}/notes` (label and first entry), and an entry with `POST /api/task-notes/{id}/entries`.
- `GET /api/task-statuses` lists the statuses in their order, each with its kind (`category`), whether it's its kind's default and how many tasks have it. A task's `status` is a status's key, and the task also carries its `statusCategory`, so a program can tell open from closed without knowing the statuses. `POST /api/task-statuses` adds one (a label and a kind; the key is made from the label).
- A task's `agentAllowed` says whether an AI agent may work on it, and the agent guidelines (Settings) tell agents to work only on those. `GET /api/tasks?agentAllowed=true&view=open&includeSubtasks=true` lists what an agent can pick up, subtasks included: a subtask marked for an agent counts even when its parent isn't.
- `POST /api/tasks` can start a task with `checklist` lines and `notes` (`[{"label": "Description", "body": "Markdown"}]`), all saved in one go.
- Time tracking: `POST /api/tasks/{id}/timer` starts a task's timer (409 `timer_running` if it runs already), `POST /api/tasks/{id}/timer/stop` `{"note": "..."}` stops it, `POST /api/tasks/{id}/time-entries` adds time by hand (`startedAt`, `endedAt`, `note`), `PATCH /api/time-entries/{id}` corrects an entry (an end stops a running one), and `DELETE` with `/restore` deletes and restores one. Each task carries `trackedSeconds` (its finished entries added up) and `timerStartedAt` (null unless its timer runs); `GET /api/tasks/{id}` adds `timeEntries`. An entry an agent makes names it (`agent`, from its User-Agent), and the agent guidelines ask agents to time their work: start when they start, stop with a note when they finish or wait for the user. A timer the user started before asking (its entry has no `agent`) is taken over and stopped by the agent the same way; another agent's is left alone. The history records a timer started and stopped, and time added, changed, deleted and restored.
- `GET /api/settings` and `PATCH /api/settings` read and change the settings (one record). `logLevel` (info or debug) isn't stored: it belongs to the running server, and starts from `LOG_LEVEL` in `.env`. `logRetentionDays` (1 to 365) is how many days of log files are kept. `backupRetentionDays` (1 to 365) is how many days of backups are kept; lowering it deletes older ones right away. `GET /api/backups` lists the open database's backups and says whether backups are on (and why not), and `POST /api/backups` makes one now (`backups_off` when they're off). `terminalEnabled` switches the terminal module on or off (off closes its open terminals). `agentGuidelines` is the agent guidelines' Markdown, with `agentGuidelinesDefault` true while it's the built-in text; sending `null` or an empty text goes back to it.
- `GET /api/terminal` says whether the terminal module is on, whether it can run on this computer, how many terminals run, and where they start. `GET /api/terminal/chats` lists the latest claude chats in that folder, or in the one given as `?folder=`. The terminals themselves are a WebSocket at `/api/terminal` (section 10).
- A change made through the API without the `X-Work-Hub-Client` header (which the web app sends) came from something else, such as claude in the terminal; open pages are told to reload their data.
- `GET /api/task-events` lists the latest changes to all tasks, newest first, with each task's title and who made it (`sender`, as the server log names them) (`?limit=`, `?offset=` for numbered pages or `?beforeId=` for the next page, `?taskId=` for one task, `?since=` and `?until=` for a stretch of time, `?kind=` for a type of change, `?madeBy=app|agent|other`); `total` counts all that match.
- `GET /api/notifications` lists what the bell shows, with the unread count. `POST /api/notifications/{id}/pop-up` claims an alert's pop-up, `PATCH /api/notifications/{id}` marks one read or unread, and `POST /api/notifications/read-all` marks them up to an id.
- `GET /api/dashboard?weeks=12&timeZone=Europe/Warsaw` answers every number on the dashboard in one go, counted in the given time zone.
- Lists answer `{ "items": [...], "total": 42 }`.
- `GET /api/tasks` sorts by priority first, and a task counts as urgent as its most urgent open subtask (`effectivePriority` on each task); then by due date, then by `position` (the order set by dragging), then newest first. `POST /api/tasks/order` with `{"ids": [12, 7, 30]}` puts those top-level tasks in that order among themselves, by handing their positions out again, so the tasks not sent keep their places; the first time, all top-level tasks are numbered in their current order, which moves nothing. Subtasks of one task can be sent instead: their position is their place in its panel (and under it in a list), and a new subtask, or a task made a subtask, goes after the others. Top-level tasks and subtasks, or subtasks of different tasks, can't be sent together (`different_parents`). Reordering isn't recorded in the history, and doesn't change the tasks' `updatedAt`. `?parentId=12&sort=position` lists one task's subtasks in the panel's order, and a subtask carries its parent's title (`parentTitle`).

### Deleting

Nothing is ever really deleted:

- `DELETE` on a group, client, project, tag, task status, task note or note entry only marks it as deleted (`deletedAt`), and `POST …/{id}/restore` brings it back. Lists leave deleted items out unless asked with `includeDeleted=true`. A deleted note hides its entries with it.
- Tasks are cancelled, not deleted: set their status to `cancelled`.
- **Deleting permanently** (the only exception): a cancelled task (`DELETE /api/tasks/{id}/permanently`), with its notes, checklist, history, notifications and subtasks, which must be cancelled too (`task_not_cancelled`, `subtasks_not_cancelled`); and a note or entry already deleted (`DELETE /api/task-notes/{id}/permanently`, `DELETE /api/task-note-entries/{id}/permanently`; `note_not_deleted`, `entry_not_deleted`), a note with its entries. A deleted client (`DELETE /api/clients/{id}/permanently`; `client_not_deleted`) goes with its passport, its projects and their passports, and its tasks (its own and those in its projects, with their subtasks), which must all be cancelled (`tasks_not_cancelled`, naming them); a group's own client can't be (`built_in_client`). The task panel offers it next to _Reopen_ on a cancelled task, and a deleted client's page next to _Restore_, after asking, and the bell next to _Undo_ on a deleted note or entry (the notification's `purgePath`). It can't be undone: the bell's notification says so (`purgedAt`). A deleted subtask leaves "Subtask … deleted permanently" in its parent's history, a note or entry a line in its task's, and the log says who did it.
- A task status that tasks still have needs `?moveTasksTo=<key>` on its `DELETE`: those tasks move there first, each with a history entry.
- Each delete adds a notification to the bell's list, with the path that restores it (see section 8).
- The only things removed for real are a task's checklist lines and a passport's custom fields, since changing those is like editing text.

### Server log

The server writes its log to the terminal and to one file per day (`data/logs/workhub-2026-12-10.log`, kept 14 days unless changed in Settings). Each entry is one line: the local date and time, a level, its kind, and the message.

```
[2026-12-10 21:30:12] INFO  Task     #24 "Fix the header": Status changed from To do to Waiting (by claude-agent (task #24))
[2026-12-10 21:30:13] INFO  Client   #3 "Acme": Domain changed from none to "acme.com"; Guidelines changed (by the app)
[2026-12-10 21:30:14] WARN  Request  POST /api/task-notes/99/entries 404 not_found: Note 99 does not exist (2.1 ms, by curl/8.7.1)
[2026-12-10 21:30:15] DEBUG Request  GET /api/health 200 (0.3 ms, 52 B, by the app)
```

- **Kinds**: `Server` (starting, where the database and the files are), `Request` (requests to the API), `Terminal`, `Backups`, and one per thing that changes: `Task`, `Client`, `Project`, `Group`, `Tag`, `Status` and `Settings`.
- **Always (info)**: the server's own messages, every saved change in words, ending with who made it (`(by the app)`, `(by claude-agent (task #24))`) (a task's from its history; for clients, projects, groups, tags and statuses: added, which fields changed from what to what, deleted, restored; for the settings, which changed, and the log level), and every request the API refuses (a warning, 400 to 499) or fails on (an error, 500 or more), with the error's code, its message, each problem validation found, and who sent it. Long texts (guidelines, passport fields, agent guidelines) are only said to have changed. The sort order of groups and statuses isn't logged.
- **Debug adds** a line for each request that went fine, health checks and `304 Not Modified` answers included, with how long it took, the size of the answer and who sent it; and below each change, what it sent (cut after 300 characters).
- **Who sent it**: "the app" for the web app's requests (they carry `X-Work-Hub-Client`), "a browser" for a page opened by hand, an agent as it names itself, with the task it works on (`claude-agent (task #24)`: the agent guidelines ask agents to send that User-Agent), otherwise the program the request names, such as `curl/8.7.1`.

## 8. Alerts and notifications

The app is expected to stay open in a browser tab during the workday (a pinned tab works well). This keeps working when the app moves to a server.

- When a task's alert time (`remindAt`) comes, a pop-up shows at the top right, just below the top bar, with three buttons: **Open**, **In 10 min** and **In 1 hour**. It shows over the task panel too. If notifications are turned on in Settings, the computer shows a notification too, even when the tab is behind other windows; clicking it brings the app forward with the task open.
- The API records each alert as a **notification** when its time comes: one per task and alert time, dated with that time, and only for tasks that aren't done or cancelled. It does this whenever the list of notifications is read, so there's no timer on the server. The app reads it every 15 seconds. Browsers slow down background tabs, so there an alert can come up to about a minute late.
- Each alert pops up once, in one tab of one browser: before showing it, the app claims the pop-up from the API (`POST /api/notifications/{id}/pop-up`), and only the first claim succeeds. Reloading the page or opening another tab doesn't show it again. An alert missed by more than 12 hours, for example overnight while the computer was off, doesn't pop up; it waits in the bell's list.
- The **bell** at the far right of the top bar lists notifications, newest first, and counts the unread ones. Besides alerts, it keeps things that were deleted (with **Undo**, which goes through the thing's restore route) and changes the API refused, with what went wrong (linked to their task when there is one: a change to a task that doesn't exist is listed without a link). Those two pop up as they happen, so they're read from the start. An alert is read once you act on its pop-up, close it, or close the bell's list after looking.
- A snoozed alert gets a new time, so it becomes a new notification later. The old one stays in the list, without the snooze buttons.
- An empty alert field opens on the next full hour, and an empty due date on today. The pickers save once you're done with them: when they close after a change, or when you press the check button or Enter. Closing one without a change leaves the field as it was, and Escape drops the change.
- An alert can't be set in the past: past days are blocked in its picker, and a time earlier today moves up to the next minute. The API refuses one too (`alert_in_past`, with a minute's leeway for clocks), unless it's the alert time the task already has. A due date can be in the past (a task can start out overdue), so past days are only greyed there.
- Once an alert time has passed, the task's panel offers to set it again: in 10 minutes, in 1 hour, or tomorrow at 9:00.
- The tab title counts the open tasks that need you: due today or earlier, or with an alert that has passed. For example `(3) Work Hub`.
- **Morning summary**: the first time the app is opened on a day in a browser, one pop-up in the same place says what needs you: how many open tasks are due today and overdue, how many are stuck (subtasks count too), and each timer still running from an earlier day (at most 3, then "and N more"). Each line opens its list (`view=today`, `view=stuck`) or the task. It stays until closed, and doesn't come on a day with nothing to report. The browser remembers the day it was shown (`workhub.morningSummaryShown`), so a reload or another tab doesn't repeat it; an app left open past midnight shows the next day's within a minute. It can be switched off per browser in Settings (`workhub.morningSummary`).
- Alerts while the browser is closed are left for the menu bar widget or web push later.

## 9. Dashboard

- **Now**: four numbers (open tasks, due today including overdue ones, stuck, done this week), each opening its list of tasks. The open number also says how many of those tasks are subtasks. Open tasks per client, most first, with bars in the colour of the client's group; clicking a client opens it. The five tasks stuck the longest.
- **Over the last 4 weeks, 12 weeks, 6 months or a year**: tasks finished per week, split by group, and the time spent on the tasks finished: the time tracked on each one (its time entries), not the days from its start to Done (the total, added up, and how many tasks fell in each range from "under 15 minutes" to "over 8 hours"; tasks finished with no time tracked are left out and counted apart). Cancelled tasks don't count as finished.
- Subtasks count like any other task in every number and chart. A subtask's tracked time counts for the subtask, not again for its parent.
- Days and weeks are counted in the browser's time zone, and weeks start on Monday.
- Hovering a bar, or moving to it with the keyboard, shows the numbers behind it; on a phone, tap a week. The weekly chart and the per-client chart can also be switched to a table of the same numbers.
- Colours follow the groups. Tasks without a group are gray, so new groups get a colour from an order that stays easy to tell apart, also for colour-blind eyes, and the starting Internal group became orange (it was gray before the dashboard came).
- A hand-picked colour is drawn as it is, unless it's too pale for the card (or too dark, in dark mode): then it's darkened (or lightened) just enough to reach 3:1 contrast.
- When two groups' colours are hard to tell apart in a chart (a CIEDE2000 colour difference under 15, measured on the colours as drawn in the current colour scheme), the chart's legend says so, with a link to Settings. Settings warns too, in the Groups card and while you pick a colour.

## 10. Security and privacy

- Data stays on this computer, in one SQLite file (`data/workhub.sqlite`).
- **Backups**: while the live database is open, a copy is saved once a day in `BACKUP_DIR` (`data/backups` unless changed; empty turns backups off), with SQLite's `VACUUM INTO`, written under a temporary name and renamed when complete. Copies are named after the database file and the local time (`workhub-2026-12-20-213015.sqlite`). The server checks every hour and makes one when the day has none. Before migrations change an existing file, a `-before-update` copy is saved first (live and dev); if it fails, that's logged and the update goes on. Copies older than the days set in Settings (`backupRetentionDays`, 14) are deleted after each copy and when the setting is lowered, except the newest. The dev database gets no daily copies, but `POST /api/backups` (Back up now) works on either, and each one's copies are kept apart by name. An in-memory database has no backups. To restore, stop the app, copy a backup over the database file, delete its `-wal` and `-shm` files, and start again.
- Development (`npm run dev`) works on a copy, `data/workhub-dev.sqlite`, made from the live database the first time and with `npm run db:copy-live`. `npm run dev --db=prod` makes a fresh copy first. Development never opens the live file, and nothing is copied from dev to live. `/api/health` says which is open (`database: live` or `dev`), and an orange **DEV** badge sits beside the globe in the top bar for the copy. It also gives the server's version: when the page was built from another version (the server was left running after an update), the dot is red and says **Restart the server**. Green means connected, red with the error on hover means the API can't be reached.
- There is no login yet, so the server only listens on `127.0.0.1` and only answers requests addressed to `localhost` (this blocks other web pages from reading it through DNS rebinding).
- The terminal runs commands as you. It only opens for this app's own page on this computer: the connection must come from a loopback address (whatever `HOST` is), be addressed to `localhost`, and carry the app's own address as its `Origin`, which other web sites can't fake. Its terminals live in a separate process (the terminal host) that listens on a socket only you can open, and answers only a server that knows the secret in its token file.
- Before the app goes on a server, it needs logins (and then profiles), HTTPS, and API keys for integrations. How the terminal would work on a hosted app is still to be decided.

## 11. Roadmap

1. **Spec and skeleton** (done): this document, the project setup, the database tables, the API foundation and docs page, the web app shell.
2. **Clients, projects and tasks** (done): the API and screens for everything in sections 3 to 7.
3. **Alerts and dashboard** (done): sections 8 and 9.
4. **Everyday features** (done, 0.1.1 to 0.23.0): editable statuses, named notes, the notification bell, the list rework with sections and drag to reorder, the change log, the server log, the terminal with claude and the agent guidelines, time tracking, the Liquid Glass look. [CHANGELOG.md](../CHANGELOG.md) has the details.
5. **Batch 1, polish before a pre-release** (done, 0.24.0 to 0.26.5): the tidy-ups from the December review, then `develop` went into `master` as the 0.26.5 pre-release.
6. **Batch 2, version 1.0** (done, 0.27.0 to 0.29.0, released as 1.0.0): the task panel beside the list, smoke tests for the screens, smaller downloads, a linter and a faster start.
7. **Batch 3, collective** (done, 1.1.0): backups, the morning summary, quick links in the task panel and tags as links.
8. **After 1.0**: small changes together on one branch, then larger features each on its own branch (My day, keyboard shortcuts, sending a task to an agent, a review of past days, an MCP server, saved filter sets, images in notes, quick add, task templates and others), in the order agreed in the review document.

## 12. Decisions from review

Answered on 2026-11-29:

1. **Cancelled** stays as the fifth status. Nothing is deleted: tasks are cancelled, and everything else is marked as deleted and can be restored.
2. A task counts as stuck after **14 days** without a status change.
3. **Waiting** tasks count as stuck too, not only In progress.
4. The default groups keep their names for now. They can be renamed in Settings.
