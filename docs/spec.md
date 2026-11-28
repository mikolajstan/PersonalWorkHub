# Personal Work Hub: specification

Status: draft for review (step 1). Last updated 2026-11-28.

## 1. Purpose

One place to keep track of all my work, replacing the macOS Reminders app:

- a **task list** that remembers when each task was created, started and ended, so nothing gets lost;
- **clients** and **projects**, each with an optional **passport** (domain, how to work with them, useful details);
- a **dashboard** showing where my work goes: Netivo, my own clients, or internal work.

It runs locally in the browser, works on macOS, Windows and Linux, and is built so it can move to a server later and talk to other tools through its API.

## 2. Scope

### In version 1

- Client groups, clients, projects and passports
- Tasks with status, priority, due date, alert time, notes, checklist, subtasks, tags and a link to the CRM
- Automatic timestamps and a history of status changes
- Browser notifications for alerts, and flags on tasks that look stuck
- Dashboard with charts
- A documented JSON API that the web app itself uses

### Later (not in version 1)

- Time tracking with a start/stop timer, and a menu bar widget showing the latest tasks
- An MCP server, so AI assistants can read and create tasks
- Integrations: Netivo's CRM (possibly built on Open Mercato), Reminders import/export, the website optimization app
- Hosting on a server, with logins and separate profiles

### Not planned

- Storing passwords or other secrets in passports. Keep those in a password manager and put a note in the passport saying where to find them.

## 3. Concepts

| Term               | Meaning                                                                                                                                                                                                                                                 |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Group**          | Where work comes from: Netivo, My clients, Internal. Editable; another contractor can become a new group. Every client belongs to at most one group.                                                                                                    |
| **Client**         | A company or person I work for, or myself. Netivo itself can be a client in the Netivo group, holding internal Netivo projects such as website optimization or backups.                                                                                 |
| **Project**        | Something done for one client: a website, a retainer, an internal effort. Optional: a task can belong to a client without a project.                                                                                                                    |
| **Passport**       | Information about a client or project: domain, guidelines (how to work with them, in Markdown), and any number of custom fields such as "Hosting: OVH" or "CMS: WordPress". Every part is optional. A project's passport adds to its client's passport. |
| **Task**           | One thing to do. Has a status, a priority, optional client and project, due date, alert time, notes, checklist, subtasks and tags.                                                                                                                      |
| **Subtask**        | A full task (its own status, notes and timestamps) that belongs to a parent task. One level deep.                                                                                                                                                       |
| **Checklist item** | A quick step inside a task. Only text and done/not done.                                                                                                                                                                                                |
| **Tag**            | A free label on tasks, for anything groups and projects don't cover ("waiting for content", "SEO").                                                                                                                                                     |
| **Stuck task**     | A task that has stayed In progress for longer than a set number of days (default 14) without changing status. Whether Waiting counts too is open question 3.                                                                                            |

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

Any status can move to any other; the diagram shows the usual path. The server records the times; the app never asks for them:

| Field             | Set when                                                                  |
| ----------------- | ------------------------------------------------------------------------- |
| `createdAt`       | The task is created.                                                      |
| `statusChangedAt` | Every status change. Used to find stuck tasks.                            |
| `startedAt`       | The task first moves to In progress. Kept if it later goes back to To do. |
| `endedAt`         | The task moves to Done or Cancelled. Cleared if it's reopened.            |

Every status change is also saved as a **task event** (from, to, when), so the full history stays visible, even when a task was reopened.

## 5. Data model

Implemented in [`server/src/db/schema.ts`](../server/src/db/schema.ts). All ids are integers that are never reused. Timestamps are ISO 8601 in UTC. Deleting something never silently deletes tasks: their client or project is just cleared.

| Table               | Main columns                                                                                                              | Notes                                                         |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `client_groups`     | name, color, position                                                                                                     | Starts with Netivo, My clients, Internal.                     |
| `clients`           | name, group, domain, guidelines, archivedAt                                                                               | Deleting a group leaves its clients ungrouped.                |
| `projects`          | client, name, domain, guidelines, archivedAt                                                                              | Deleting a client deletes its projects.                       |
| `passport_fields`   | client _or_ project, label, value, position                                                                               | Belongs to exactly one client or one project.                 |
| `tasks`             | title, notes, status, priority, client, project, parent, dueDate, remindAt, externalId, externalUrl, position, timestamps | Subtasks have a parent. Deleting a task deletes its subtasks. |
| `task_events`       | task, type, fromStatus, toStatus, createdAt                                                                               | The history of a task.                                        |
| `checklist_items`   | task, text, done, doneAt, position                                                                                        |                                                               |
| `tags`, `task_tags` | name, color                                                                                                               | Many tags per task.                                           |

Rules the API will enforce in step 2:

- When a task has a project, its client is that project's client.
- Subtasks are one level deep, and inherit the parent's client and project unless set.
- `dueDate` is a calendar date (`2026-12-01`) with no time zone; `remindAt` is an exact moment.

## 6. Screens

- **Tasks** (home): quick-add bar at the top; list filtered by status, group, client, project, tag, priority and due date; saved views for _Today_, _Upcoming_, _Stuck_ and _Done recently_. Clicking a task opens a side panel with notes, checklist, subtasks, tags, CRM link and history.
- **Clients**: clients grouped by group. A client page shows its passport, its projects and its tasks. A project page shows the project's passport and tasks.
- **Dashboard**: tasks finished per week by group, open tasks per client, how long tasks take from start to end, stuck tasks.
- **Settings**: groups, tags, the number of days before a task counts as stuck, notifications.

## 7. API

Everything the web app does goes through the API, so any other tool can do the same.

- JSON over HTTP under `/api`, following REST conventions: `GET /api/tasks`, `POST /api/tasks`, `PATCH /api/tasks/12`, `DELETE /api/tasks/12`.
- Described with **OpenAPI 3.1** at `/api/openapi.json`, browsable and testable at `/api/docs`. The description is generated from the same Zod schemas that validate requests, so it can't fall out of date.
- Errors always look like `{ "error": { "code": "not_found", "message": "…", "details": … } }`. Invalid input answers `400` with `code: "validation_failed"` and a list of problems.
- Tasks carry `externalId` and `externalUrl`, so an integration can find the task it created earlier.

Planned resources for step 2: `groups`, `clients`, `projects` (with `passport-fields`), `tasks` (with `checklist`, `events` and `subtasks`), `tags`.

## 8. Alerts (step 3)

The app is expected to stay open in a pinned browser tab during the workday. A task with `remindAt` shows a browser notification at that time, and the tab title shows how many tasks are due. This keeps working when the app moves to a server. Alerts while the browser is closed are left for the menu bar widget or web push later.

## 9. Security and privacy

- Data stays on this computer, in one SQLite file (`data/workhub.sqlite`). Back it up by copying that file while the app is stopped.
- There is no login yet, so the server only listens on `127.0.0.1` and only answers requests addressed to `localhost` (this blocks other web pages from reading it through DNS rebinding).
- Before the app goes on a server, it needs logins (and then profiles), HTTPS, and API keys for integrations.

## 10. Roadmap

1. **Spec and skeleton** (this pull request): this document, the project setup, the database tables, the API foundation and docs page, the web app shell.
2. **Clients, projects and tasks**: the API and screens for everything in sections 3 to 7.
3. **Alerts and dashboard**: notifications, stuck-task flags, charts.

## 11. Open questions for review

1. Is **Cancelled** worth having as a fifth status, or should dropped tasks just be deleted?
2. Is **14 days** the right default before a task in progress counts as stuck?
3. Should **Waiting** tasks count as stuck too, or only In progress?
4. Do the default groups need different names than **Netivo, My clients, Internal**?
