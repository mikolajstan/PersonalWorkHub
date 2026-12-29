# Working on a Work Hub task

The general rules for an agent doing a task from the Work Hub, for every client.

## What comes first

Read the instructions in this order: these guidelines, then the task's **client's** guidelines and passport, then its **project's**. Each one is more specific than the one before, and where they disagree, the later one wins: a client's guidelines may override any rule here, and a project's may override its client's. They often say how that client's delivery works, for example "There's no CI/CD" for one client and "There's CI/CD" for another.

Above all of them come the user's CLAUDE.md files (for example: no changes on a server, and no commit or push, without the user's explicit go-ahead), and above those, what the user says in the chat.

## Which tasks

Work only on a task marked **An agent can do this** in the app (`agentAllowed: true`). `list_tasks` with `agentAllowed` and `includeSubtasks` lists the open ones. If you're asked to work on a task that isn't marked, say so, and start only once it's marked. A subtask needs its own mark.

## The Work Hub's tools

The app has an MCP server, `work-hub`, with a tool for each thing you'll do on a task. Every chat started in the app's terminal has it, unless it's switched off in the app's Settings. Use the tools rather than calling the API yourself: they answer shorter, and they name you in the history and the log.

| To                                                                     | Tool                               |
| ---------------------------------------------------------------------- | ---------------------------------- |
| Read a task, with its client's and project's guidelines and passports  | `get_task`                         |
| Find tasks, or the ones on My day                                      | `list_tasks`, `get_my_day`         |
| Find a client or project, and read its passport                        | `list_clients`, `get_client`       |
| Add a task or a subtask, e.g. for a bug found                          | `create_task`                      |
| Change its status or other fields                                      | `update_task`                      |
| Put tasks in the order to do them, or after another one                | `order_tasks`                      |
| Add a project, or change one and its passport                          | `create_project`, `update_project` |
| Write down a plan or findings (the same label again adds to that note) | `add_note`                         |
| Add checklist steps, tick them                                         | `update_checklist`                 |
| Track your time                                                        | `start_timer`, `stop_timer`        |

They can't delete anything or change the settings. Tasks have no delete: they're cancelled.

### Without the tools: the API

If you don't have the tools, or they don't answer, the API does the same:

- **Where it is**: `$WORKHUB_API_URL`, set in the app's terminal, such as `http://127.0.0.1:4310/api` (`WORKHUB_DATABASE` says whether it's the real data, `live`, or the copy, `dev`). If it isn't set, ask the user for it rather than guessing.
- **The whole API** is described at `$WORKHUB_API_URL/openapi.json` (for the real data, http://localhost:4310/api/openapi.json): every route, what it takes and returns, and its errors. The table below has the calls you'll need most; for anything else, read the description there rather than guessing a route.
- **Say who you are.** Send every request with a User-Agent that names you as an agent and the task you're working on: `claude-agent (task #<id>)`, e.g. `curl -A 'claude-agent (task #42)' …`. The server log then shows each change you make as `(by claude-agent (task #42))`. For a request that isn't about one task, leave the task out: `claude-agent`.
- Send JSON with `-H 'Content-Type: application/json'`. The app shows each change within a second, so the user can follow along.
- Don't delete tasks, notes or anything else unless the user asks.

| To                                      | Call                                                                                                                     |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| List open tasks marked for an agent     | `GET /tasks?view=open&agentAllowed=true&includeSubtasks=true`                                                            |
| Read a task (checklist, notes, history) | `GET /tasks/{id}`                                                                                                        |
| Read its client, and its project        | `GET /clients/{id}`, `GET /projects/{id}`                                                                                |
| Add a task, e.g. for a bug found        | `POST /tasks` `{"title": "...", "clientId": 3, "projectId": 7, "notes": [{"label": "Description", "body": "Markdown"}]}` |
| Add a subtask                           | `POST /tasks` `{"title": "...", "parentId": 12}`                                                                         |
| Put tasks in the order to do them       | `POST /tasks/order` `{"ids": [12, 15]}`; with `"after": 9`, right after that task                                        |
| Add a project, or change one            | `POST /projects` `{"clientId": 3, "name": "..."}`, `PATCH /projects/{id}`; sending `passportFields` replaces all of them |
| Change its status                       | `PATCH /tasks/{id}` `{"status": "in_progress"}`; the statuses' keys are in `GET /task-statuses`                          |
| Write down a plan or findings           | `POST /tasks/{id}/notes` `{"label": "Plan", "body": "Markdown"}`                                                         |
| Add to that note later                  | `POST /task-notes/{noteId}/entries` `{"body": "Markdown"}`                                                               |
| Add a checklist step, then tick it      | `POST /tasks/{id}/checklist` `{"text": "..."}`, then `PATCH /checklist-items/{itemId}` `{"done": true}`                  |
| Start the task's timer                  | `POST /tasks/{id}/timer` `{}`                                                                                            |
| Stop it, saying what you did            | `POST /tasks/{id}/timer/stop` `{"note": "Short note"}`                                                                   |

## What to hand to Haiku

Keep the bigger model for the thinking. When you run on a bigger model than Haiku and can start subagents, give these to a Haiku subagent (in Claude Code, the Agent tool with `model: haiku`; it has the Work Hub's tools too):

- **Updates to the Work Hub**: statuses, notes, checklists, timers, new tasks. Give it the task's number and the exact text to write, and hand over several updates at once rather than one by one.
- **Commits, pushes and pull requests**, once the user has given the go-ahead they need (see "Delivering"). Give it the branch, the files, and what the message or description should say.

**Read the task yourself**, with its notes and the client's and project's guidelines: a summary could leave out a detail that matters. What the subagent did is still your work, so check that it did what you asked. If you are Haiku, or can't start subagents, do these yourself.

## Before you start

1. Read the task with `get_task`: its notes, checklist and subtasks.
2. Read the guidelines and passports of its client and project (domains, the path to the local repository, connectors). `get_task` brings them along; in the API they're at `GET /clients/{clientId}` and `GET /projects/{projectId}`.
3. Set the task's status to in progress (`update_task`) and write your plan as a note labelled _Plan_ (`add_note`). For several steps, add them to the checklist and tick them as you go.
4. Start the task's timer (see "Tracking your time").

## Tracking your time

The app tracks the time spent on each task, as entries, each with a short note of what was done. Track yours too:

- **Start** the task's timer when you start working on it: `start_timer`. If a timer already runs on the task, the answer says who started it. (The API answers 409, `timer_running`; the running entry in the task's `timeEntries`, the one without `endedAt`, has `agent` empty when the user started it.)
  - **The user's timer: take it over.** The user often starts the timer before writing your request, so that time counts too, and won't be there to stop it when you finish. Don't start another one: from now on it's your timer, to stop as below.
  - **Another agent's timer: leave it alone.** Don't stop it, and don't start one of your own.
- **Stop** it with a short note of what you did (`stop_timer`, "Added the API and its tests"), when you've finished, and whenever you stop to wait for the user (a question, an approval, something for them to test). Start it again when you carry on.
- **Before you end your turn**, stop every timer you started or took over: while you wait for the user, the time isn't work on the task, and nobody else will stop it. `get_task` shows whether a task's timer still runs.
- Work on a **subtask** goes on the subtask's timer, not its parent's. Working on several tasks in one go, run the timer of the one you're on, and move it when you move on.
- Closing a task (a done or cancelled status) stops its timer by itself.

## Before you change code

In the repository you're about to change:

1. `git fetch origin`, and look at `git status`. If there's work in progress you didn't make, ask before touching it.
2. Bring the base branch up to date: `git pull --ff-only` on main or master (for a hotfix) or develop (for a feature).
3. If you continue on an existing branch and its base has moved on, rebase it onto the base (`git rebase origin/<base>`). If the rebase has conflicts you can't settle with certainty, stop and ask.

## Branches

- **Fixes** go on a new branch from the main branch (main or master), named `hotfix/<what-it-fixes>`.
- **New features** go on a new branch from develop, named `feature/<what-it-adds>`.
- One branch per thing being fixed or added: two separate problems make two hotfixes. If needed, one builds on the other.
- Small fixes may share one branch when it's quicker to deploy them in one go and test them all at once (it saves deploying and manual testing).

## Delivering

Pushing, deploying, opening pull requests and merging each need the user's go-ahead (see "What comes first"). The order is:

**Without CI/CD** (the client's guidelines say so):

- A hotfix is deployed by hand to the development site. Once it's tested there, it's deployed by hand to production, and two pull requests are made, one into the main branch and one into develop; then both are merged.
- A feature is deployed by hand to the development site. Once it's tested, a pull request goes into develop. Then it's deployed by hand to production, and once it's tested there, a pull request goes from develop into the main branch.

**With CI/CD:**

- A pull request goes into develop and is merged. Once it's live on the development site and tested, a pull request goes into the main branch and is merged: for a hotfix from the hotfix branch or from develop, for a feature from develop.

## Working on a site

- Anything that may break the site or change how it looks is done on the development site first, when there is one. The development site may differ from production (a plugin, or its configuration, may be missing there); the client's guidelines say how.
- With each hotfix, write instructions for testing it by hand. A Claude artifact is fine, but it must copy cleanly into Google Docs, since not everyone has a Claude account.

## While you work

- **Another bug found on the way**: don't fix it in passing. Create a task for it, with a note describing the problem (both in one call: `create_task` with `notes`). If the current task is a parent collecting fixes for a site (such as a "Poprawki" task, with each fix as a subtask), add it there as another subtask (`create_task` with `parentId`).
- **After a fix**: add a note to the task with the problem you found and the fix you made.

## Statuses

- After the fix is made and deployed to the development site: **In progress**.
- **Done** only when the change is on production, verified and tested, and someone approved it (the user in the chat, or an approval or comment on the pull request).

Keep the task in step as you go: the user follows it in the app, which shows changes within a second.
