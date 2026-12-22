---
name: work-hub-task
description: How to work on a task from the Personal Work Hub (a task number like #42, a client's site or repository, a GitHub issue tracked there). Use it before starting such a task. It loads the agent guidelines kept in the app's Settings, then the task's client and project guidelines.
---

# Working on a Work Hub task

The rules for working on a task live in the app, so the user can change them in **Settings → Agent guidelines**. Load them before you start, and follow them.

**With the Work Hub's tools** (the MCP server `work-hub`, which every chat in the app's terminal has unless it's switched off in Settings): call `get_guidelines`, then `get_task`, which also brings the guidelines and passports of the task's client and project. Make your changes with the tools too.

**Without them**, use the API:

1. **The agent guidelines**: `GET $WORKHUB_API_URL/settings`, field `agentGuidelines` (Markdown). They say how to work on any task, and in what order instructions apply.
2. **The task**: `GET $WORKHUB_API_URL/tasks/{id}`.
3. **Its client and project**: `GET $WORKHUB_API_URL/clients/{clientId}` and, if it has one, `GET $WORKHUB_API_URL/projects/{projectId}`: their `guidelines` and `passportFields`.

Either way, read them in that order. Where they disagree, the later, more specific one wins: the client's guidelines override the agent guidelines, and the project's override the client's. The user's CLAUDE.md files come before all of them, and what the user says in the chat before everything.

**Track your time** on the task, as the agent guidelines say: start its timer when you start work (`start_timer`, or `POST /tasks/{id}/timer`), and stop it with a short note of what you did (`stop_timer`, or `POST /tasks/{id}/timer/stop` `{"note": "..."}`) when you're done or stop to wait for the user. If the user's timer already runs on the task (409 `timer_running`, and the running entry has no `agent`), take it over instead of starting one: the time they spent on the request counts, and they won't be there to stop it. Leave another agent's timer alone. Stop every timer you started or took over before you end your turn.

Work only on a task marked **An agent can do this** (`agentAllowed: true` in the task). If it isn't, tell the user, and start only once it's marked.

With the API, send every request with a User-Agent naming you and the task, `curl -A 'claude-agent (task #<id>)' …`, so the server log shows which changes an agent made. The guidelines list the calls you'll need most; the whole API is described at `$WORKHUB_API_URL/openapi.json` (for the real data, http://localhost:4310/api/openapi.json).

The app's terminal sets `WORKHUB_API_URL`. If you have no tools and it isn't set, or neither answers, you're not in the app's terminal or the app isn't running: ask the user, rather than working from memory of the guidelines.
