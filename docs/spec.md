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

- Deleting data. Nothing is ever removed: clients, projects, groups and tags are marked as deleted and can be restored, and tasks are cancelled instead. See section 7.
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
| **Stuck task**     | A task that has stayed In progress or Waiting for 14 days without changing status.                                                                                                                                                                      |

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

Implemented in [`server/src/db/schema.ts`](../server/src/db/schema.ts). All ids are integers that are never reused. Timestamps are ISO 8601 in UTC. Rows are never deleted by the app (see section 7), so tasks always keep their client and project.

| Table               | Main columns                                                                                                              | Notes                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `client_groups`     | name, color, position, deletedAt                                                                                          | Starts with Netivo, My clients, Internal.                               |
| `clients`           | name, group, domain, guidelines, deletedAt                                                                                | Clients of a deleted group show as ungrouped.                           |
| `projects`          | client, name, domain, guidelines, deletedAt                                                                               | A deleted client hides its projects too.                                |
| `passport_fields`   | client _or_ project, label, value, position                                                                               | Belongs to exactly one client or one project.                           |
| `tasks`             | title, notes, status, priority, client, project, parent, dueDate, remindAt, externalId, externalUrl, position, timestamps | Subtasks have a parent. Never deleted, only cancelled.                  |
| `task_events`       | task, type, fromStatus, toStatus, createdAt                                                                               | The history of a task.                                                  |
| `checklist_items`   | task, text, done, doneAt, position                                                                                        |                                                                         |
| `tags`, `task_tags` | name, color, deletedAt                                                                                                    | Many tags per task. A deleted tag disappears from tasks until restored. |

Rules the API enforces:

- When a task has a project, its client is that project's client.
- Subtasks are one level deep, and inherit the parent's client and project unless set.
- A task can only be moved to a client or project that isn't deleted.
- Group and tag names are unique, ignoring upper and lower case. Creating one with the name of a deleted one restores it.
- `dueDate` is a calendar date (`2026-12-01`) with no time zone; `remindAt` is an exact moment.

## 6. Screens

- **Tasks** (home): quick-add bar at the top; list filtered by status, group, client, project, tag, priority and due date; views for _Open_, _Today_ (due today or overdue), _Next 7 days_, _Stuck_, _Done_ (latest first) and _All_. Clicking a task opens a side panel with notes, checklist, subtasks, tags, CRM link and history.
- **Clients**: clients grouped by group. A client page shows its passport, its projects and its tasks. A project page shows the project's passport, its client's passport, and its tasks.
- **Dashboard**: tasks finished per week by group, open tasks per client, how long tasks take from start to end, stuck tasks.
- **Settings**: groups and tags. Step 3 adds the number of days before a task counts as stuck, and notifications.

## 7. API

Everything the web app does goes through the API, so any other tool can do the same.

- JSON over HTTP under `/api`, following REST conventions: `GET /api/tasks`, `POST /api/tasks`, `GET /api/tasks/12`, `PATCH /api/tasks/12`.
- Described with **OpenAPI 3.1** at `/api/openapi.json`, browsable and testable at `/api/docs`. The description is generated from the same Zod schemas that validate requests, so it can't fall out of date.
- Errors always look like `{ "error": { "code": "not_found", "message": "…", "details": … } }`. Invalid input answers `400` with `code: "validation_failed"` and a list of problems.
- Tasks carry `externalId` and `externalUrl`, so an integration can find the task it created earlier.

- Resources: `groups`, `clients`, `projects`, `tags`, `tasks` and `checklist-items`. A client's or project's custom passport fields travel inside it as one list, replaced as a whole when saved. A task comes with its tags, and `GET /api/tasks/{id}` adds its checklist, subtasks and history.
- Lists answer `{ "items": [...], "total": 42 }`.

### Deleting

Nothing is ever really deleted:

- `DELETE` on a group, client, project or tag only marks it as deleted (`deletedAt`), and `POST …/{id}/restore` brings it back. Lists leave deleted items out unless asked with `includeDeleted=true`.
- Tasks have no `DELETE`. Set their status to `cancelled` instead.
- The only things removed for real are a task's checklist lines and a passport's custom fields, since changing those is like editing text.

## 8. Alerts (step 3)

The app is expected to stay open in a pinned browser tab during the workday. A task with `remindAt` shows a browser notification at that time, and the tab title shows how many tasks are due. This keeps working when the app moves to a server. Alerts while the browser is closed are left for the menu bar widget or web push later.

## 9. Security and privacy

- Data stays on this computer, in one SQLite file (`data/workhub.sqlite`). Back it up by copying that file while the app is stopped.
- There is no login yet, so the server only listens on `127.0.0.1` and only answers requests addressed to `localhost` (this blocks other web pages from reading it through DNS rebinding).
- Before the app goes on a server, it needs logins (and then profiles), HTTPS, and API keys for integrations.

## 10. Roadmap

1. **Spec and skeleton** (done): this document, the project setup, the database tables, the API foundation and docs page, the web app shell.
2. **Clients, projects and tasks** (done): the API and screens for everything in sections 3 to 7.
3. **Alerts and dashboard**: notifications, stuck-task flags, charts.

## 11. Decisions from review

Answered on 2026-11-29:

1. **Cancelled** stays as the fifth status. Nothing is deleted: tasks are cancelled, and everything else is marked as deleted and can be restored.
2. A task counts as stuck after **14 days** without a status change.
3. **Waiting** tasks count as stuck too, not only In progress.
4. The default groups keep their names for now. They can be renamed in Settings.
