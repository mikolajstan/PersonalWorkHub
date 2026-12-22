# Notes for Claude

## This repository

Personal Work Hub: a local app for tasks, clients and projects. [README.md](README.md) says how to run it, [docs/spec.md](docs/spec.md) what it does.

- npm workspaces: `shared/` (Zod schemas and types both sides use), `server/` (Express API and SQLite via Drizzle), `web/` (React and Mantine).
- Before a pull request: `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and `npm run test:e2e` (the smoke tests in a browser; they start their own server on port 4330 with an in-memory database). Add a smoke test when you add a page or a main flow.
- Branches: `feature/...` or `fix/...` cut from `develop`, with a pull request back into `develop`. Each pull request raises the version in all four `package.json` files and `package-lock.json`, and adds a section to [CHANGELOG.md](CHANGELOG.md).
- `npm run dev` works on a dev copy of the data. Nothing may ever copy data from dev to the live database.

## The Work Hub's tools and API, from the app's terminal

When you run in the terminal inside the app (the button in its top bar), you have the Work Hub's tools, unless they're switched off in Settings: the MCP server `work-hub` (`get_guidelines`, `get_task`, `update_task`, `add_note`...). Use them to read tasks and keep them in step. Two variables are set as well, for the API, which does the same and more:

- `WORKHUB_API_URL`: the running app's API, such as `http://127.0.0.1:4310/api`.
- `WORKHUB_DATABASE`: `live` for the real data (`npm start`), or `dev` for the copy (`npm run dev`).

To work on a task (a client's site or repository, a GitHub issue), follow the **work-hub-task** skill, [.claude/skills/work-hub-task/SKILL.md](.claude/skills/work-hub-task/SKILL.md). It loads the agent guidelines the user keeps in Settings (`agentGuidelines` in `GET /settings`: what to read first, git before changing code, branches, delivery with or without CI/CD, notes and statuses), then the task's client and project guidelines, which override them.

Without the tools, use the API to keep the user's tasks in step with your work. The app shows changes made through it within a second, so the user can follow along. The whole API is described at `$WORKHUB_API_URL/openapi.json`. Send JSON with `-H 'Content-Type: application/json'`, and name yourself and the task in the User-Agent, `curl -A 'claude-agent (task #12)'`, so the server log shows which changes an agent made. Work only on tasks marked **An agent can do this** (`agentAllowed: true`).

| To                                      | Call                                                                                                    |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| List open tasks marked for an agent     | `GET /tasks?view=open&agentAllowed=true&includeSubtasks=true`                                           |
| Read a task (checklist, notes, history) | `GET /tasks/{id}`                                                                                       |
| Add a task, e.g. for a GitHub issue     | `POST /tasks` `{"title": "...", "externalUrl": "<issue URL>", "agentAllowed": true}`; `notes` too       |
| Add a subtask                           | `POST /tasks` `{"title": "...", "parentId": 12}`                                                        |
| Change its status                       | `PATCH /tasks/{id}` `{"status": "in_progress"}`; the statuses' keys are in `GET /task-statuses`         |
| Write down a plan or findings           | `POST /tasks/{id}/notes` `{"label": "Plan", "body": "Markdown"}`                                        |
| Add to that note later                  | `POST /task-notes/{noteId}/entries` `{"body": "Markdown"}`                                              |
| Add a checklist step, then tick it      | `POST /tasks/{id}/checklist` `{"text": "..."}`, then `PATCH /checklist-items/{itemId}` `{"done": true}` |
| Start the task's timer                  | `POST /tasks/{id}/timer` `{}`                                                                           |
| Stop it, saying what you did            | `POST /tasks/{id}/timer/stop` `{"note": "Short note"}`                                                  |

- Track the time you spend on a task: start its timer when you start work, and stop it with a note of what you did when you're done or stop to wait for the user, always before you end your turn (see the agent guidelines). If the user's timer already runs on it, take that one over and stop it the same way; leave another agent's alone.
- Read GitHub issues with `gh issue view <number>` and `gh issue list`.
- Don't delete tasks, notes or anything else through the API unless the user asks.
- Changing the tools themselves: they're in `server/src/mcp/`, call the services directly, and keep their answers short, since those fill the agent's context. A new service rule usually needs no change there; a new field an agent should see or set does.
