# Personal Work Hub

A local personal dashboard for managing projects, clients and everyday tasks. It runs on your own computer, in the browser, on macOS, Windows or Linux.

What it does, and why, is described in [docs/spec.md](docs/spec.md). All three steps of the first version are done: tasks (with checklists, subtasks, tags and their history), clients, projects, passports, alerts, the dashboard and settings all work. What changed in each version is in [CHANGELOG.md](CHANGELOG.md).

Nothing is ever deleted: tasks are cancelled, and groups, clients, projects and tags are marked as deleted and can be restored (turn on **Show deleted**).

## Getting started

You need [Node.js](https://nodejs.org) 22.22 or newer (the current LTS version is best) and Git.

```bash
git clone https://github.com/mikolajstan/PersonalWorkHub.git
cd PersonalWorkHub
npm install
npm run dev
```

Then open **http://localhost:5310**. The API documentation is at **http://localhost:5310/api/docs** (also under **Settings → App**). The API server runs on port 4320, so `npm run dev` and `npm start` (on 4310) can run at the same time: the dev app on 5310, your real data on 4310.

`npm run dev` starts two programs side by side, and their output is labelled `[api]` and `[web]`. Saving a file reloads the page or restarts the API on its own. Stop both with `Ctrl+C`.

`npm run dev` works on the **dev database**, a copy of your data, so trying things out never touches the real tasks. An orange **DEV** badge sits beside the globe in the top bar while it's open. The first time, the copy is made from the live database on its own. For a fresh copy of the live data, start with `npm run dev --db=prod` (or `npm run dev -- --db=prod`, if npm warns about the first form), or run `npm run db:copy-live` while `npm run dev` is stopped. A fresh copy replaces the dev data; the old dev database is kept as `data/workhub-dev.previous.sqlite`. Data only ever goes from the live database to the dev one: development mode never opens the live file, and nothing copies back.

The commands are the same on Windows (PowerShell or Command Prompt) and macOS.

### Everyday use

```bash
npm start
```

This builds the web app (only when its code changed since the last build, so a restart is quick) and serves everything from one program at **http://localhost:4310**. It's lighter than `npm run dev` and doesn't reload when files change, so use it when you're using the app rather than working on it.

Alerts only come while the app is open in a browser tab, so keep it open while you work (a pinned tab is handy). To get them as notifications from your computer, even when the tab is hidden, open **Settings** and click **Turn on notifications**. The tab's title shows how many tasks need you today, like `(3) Work Hub`.

### From the keyboard

`Cmd+/` (`Ctrl+/` on Windows and Linux) opens a search bar that goes to any task, client, project or page. `Shift+T` starts a new task, `/` goes to the search (and `Escape` leaves it), the up and down arrows and `Enter` pick a task in a list, `Ctrl+Shift+T` and `Ctrl+Shift+C` go to Tasks and Clients (the other pages can be given keys; outside a Mac, browsers keep `Ctrl+Shift+T` for themselves), and `Shift+/` shows every shortcut. In an open task's panel, hold `Alt+D` (`Option+D` on a Mac) and press `↓`, `↑` or `→` to unfold, fold or switch its Details; `S`, `C`, `N`, `T` and `H` do the same for the other sections. Change them, or switch them off, in **Settings → App → Keyboard shortcuts**; each browser keeps its own.

## Commands

| Command                | What it does                                                                                                                                                  |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`          | Development mode: API on port 4320, web app with live reload on port 5310, on the dev database. `--db=prod` first makes it a fresh copy of the live one.      |
| `npm start`            | Builds the web app if its code changed, then serves the app and the API on port 4310, on the live database.                                                   |
| `npm run build`        | Builds the web app, always.                                                                                                                                   |
| `npm run db:copy-live` | Makes the dev database a fresh copy of the live one. The old copy is kept as `data/workhub-dev.previous.sqlite`.                                              |
| `npm test`             | Runs the automated tests.                                                                                                                                     |
| `npm run test:e2e`     | Smoke tests in a real browser: every page opens, a task is added, its timer runs. They use their own empty database. Once: `npx playwright install chromium`. |
| `npm run typecheck`    | Checks the TypeScript types in every package.                                                                                                                 |
| `npm run lint`         | Looks for likely bugs with oxlint, including the React hooks rules (missed effect dependencies, hooks called conditionally).                                  |
| `npm run format`       | Formats every file with Prettier.                                                                                                                             |
| `npm run db:generate`  | Creates a migration after you change `server/src/db/schema.ts`.                                                                                               |
| `npm run db:studio`    | Opens Drizzle Studio, a browser tool to look at and edit the database.                                                                                        |

## Settings

Defaults work out of the box. To change them, copy `.env.example` to `.env` and uncomment the lines you need: the port, where the database file lives, extra host names allowed to reach the server, the server log, or the backup folder.

## The server log

The server log has one line per entry: the date and time, a level, what the entry is about (its kind, such as `Task`, `Client`, `Settings` or `Request`) and the message, for example:

```
[2026-12-10 21:30:12] INFO  Task     #24 "Fix the header": Status changed from To do to Waiting (by the app)
[2026-12-10 21:30:14] WARN  Request  POST /api/task-notes/99/entries 404 not_found: Note 99 does not exist (2.1 ms, by curl/8.7.1)
```

It goes to the terminal (in colour) and to one file per day in `data/logs` (`workhub-2026-12-10.log`). `npm run dev` writes files of its own (`workhub-dev-2026-12-10.log`), with `DEV` after the time on each line. Files older than 14 days are deleted; **Settings → Server log** changes the number of days. The same page lists the latest changes to tasks.

By default the log has every change, in words (to tasks, clients, projects, groups, tags, statuses and the settings), with who made it (the app, an agent and the task it works on, or another program), and every request the API refuses or fails on, with the reason and who sent it (the app, or a program such as claude's `curl`). The requests that went fine are debug entries: switch them on to see each request with its time, the size of the answer and who sent it, the health checks the app makes all day, and what each change sent. Switch debug on and off in **Settings → Server log** while the app runs; that lasts until the server restarts. To start with it on, set `LOG_LEVEL=debug` in `.env`. [docs/spec.md](docs/spec.md) (section 7, Server log) has the details.

In `.env`, `LOG_DIR` moves the log files (empty turns them off).

## The terminal

The terminal button in the top bar (between the colour scheme switch and the bell) opens a terminal window over the app. It's a real shell on this computer, started in the app's folder, and it starts `claude` right away, so you can steer an agent without leaving the app: for example, ask it to read an issue with `gh`, add a task for it, and start working. It uses your own Claude login and subscription, not API tokens.

- Each chat gets its own terminal. The list beside it shows the open ones and your earlier claude chats in this folder (read from `~/.claude/projects`); pick one to resume it, or start a **New chat**.
- The window can leave the browser tab: its **pop-out** button (top right) opens the terminal in a window of its own, which you can put anywhere, such as on another screen. The terminal button in the app then brings that window to the front, and the window's own button puts the terminal back into the app. The terminals keep running through all of it. If nothing opens, allow pop-ups for the app's page.
- Drag the window by its top bar to move it, and by any edge or corner to resize it.
- Hiding the window keeps everything running, and so does a server restart: the terminals live in a small process of their own (the terminal host), which `npm run dev`'s restarts don't touch. Stopping the app with `Ctrl+C` closes them.
- claude in the terminal gets the Work Hub's tools (see the next section), `WORKHUB_API_URL` (this app's API) and `WORKHUB_DATABASE` (`live` or `dev`), and [CLAUDE.md](CLAUDE.md) tells it how to add and update tasks. When something other than the app changes data through the API, the open pages reload it at once.
- In `.env`, `TERMINAL_FOLDER` sets the folder it starts in and `TERMINAL_COMMAND` what it runs (empty for just the shell).
- **Send to agent**: a task's panel (and its row, beside the timer) has a button that starts a claude chat on that task, in the terminal. A pop-up asks for the prompt: what the agent should do, and where it should wait for you ("build a fix, test it, and wait for my approval before committing"). It's kept as a note called _Starting prompt_ on the task (a note called _Initial prompt_ counts too), and the agent does what it says. A task with no such note is planned first: the agent writes a _Plan_ note and waits for your approval. **Plan first** in the pop-up asks for that plan this time even when the note says to go ahead. The chat starts in the project's or client's **work folder** (set in their passport), and sending the task again continues the same chat. An agent only works on tasks marked _An agent can do this_; sending marks it. Tick several tasks in a list and use **Send to agent…** in the box at the bottom to have one agent do them in the order you set.
- **Initialize project**, on a client's page: say what you want to build, and an agent plans the project with you in the terminal. It asks about everything that isn't clear, writes a proposal, and once you approve it, creates the project, its folder, its passport and its tasks, in the order to do them. What it's told is in Settings (App tab, _Project setup instructions_).
- **Settings → Modules** switches it off: the button goes, and open terminals close.

It needs [node-pty](https://github.com/microsoft/node-pty), which `npm install` sets up (ready-made on macOS and Windows, built on Linux). If that fails, the app still works, and the button explains why the terminal can't run.

## Tools for claude and other AI apps (MCP)

The app has an [MCP](https://modelcontextprotocol.io) server, at **http://127.0.0.1:4310/mcp** while `npm start` runs. MCP is the common way to give an AI app tools of its own, so claude can read and update your tasks without calling the API with `curl`: find and read tasks, clients and My day, add and update tasks and put them in order, add projects and change their passports, write notes, tick checklist steps, and start and stop timers. It can't delete anything or change the settings.

- **Chats in the app's terminal** have the tools already, for the data of the app they're in: a chat in the dev app works on the dev copy.
- **claude anywhere else on this computer**: run `claude mcp add --transport http --scope user work-hub http://127.0.0.1:4310/mcp` once. **Settings → App → Connect claude and other AI apps** has this ready to copy, and what Claude Desktop and other apps need.
- The history, the change log and the server log say who made each change: `claude-agent (task #12)` for claude, `mcp-agent <name>` for another app.
- **Settings → Modules** switches it off, for the terminal's chats too.

## The review

**Review** in the menu shows what you worked on in a range of days (yesterday to begin with; buttons for this and the previous week and month, and a picker for any days), from the time you tracked and the notes you wrote: a card per task, the one with the latest entry first, with its time entries and notes. **Summarize with agent** asks haiku for a written summary of the range, in a pop-up. It runs the `claude` command on this computer once, with no tools, and sends it the range's time entries and notes, so `claude` has to be installed and signed in (the same one the terminal uses). The summary isn't saved. What it asks the agent to write is the same every time, and you can change it in Settings (App tab, _Review summary request_), with a button to go back to the built-in text. In `.env`, `SUMMARY_COMMAND` sets the command (a path, if `claude` isn't on your `PATH`) and `SUMMARY_MODEL` the model.

## Your data

Everything is stored in one file: `data/workhub.sqlite`, the live database. It's ignored by Git, so it never ends up on GitHub. To start over, stop the app and delete it.

While `npm start` runs, a copy of it is saved every day in `data/backups`, and another one before an update changes the database. Copies older than 14 days are deleted (the newest always stays). Settings > App > Backups lists them, makes one on request, sets the days to keep, and says how to restore one: stop the app, copy the backup over `data/workhub.sqlite`, delete `workhub.sqlite-wal` and `workhub.sqlite-shm` if they're there, and start it again. `BACKUP_DIR` in `.env` moves the folder (empty turns backups off).

`npm run dev` uses `data/workhub-dev.sqlite` instead: a copy of the live database, made the first time and again with `npm run db:copy-live`. New migrations run on the dev copy first, so a change to the tables can be tried on real data before `npm start` applies it to the live database.

## How it fits together

```
┌───────────────────┐  HTTP  ┌────────────────────┐       ┌─────────────────────┐
│ web/   React app  │ ─────▶ │ server/   Express  │ ────▶ │ SQLite database     │
│ pages and forms   │ ◀───── │ API: checks input, │ ◀──── │ data/workhub.sqlite │
└───────────────────┘  JSON  │ applies the rules  │       └─────────────────────┘
                             └────────────────────┘
   web/ and server/ both import shared/: statuses, types and validation rules
```

The repository is split into three packages (npm "workspaces"), each with its own `package.json`:

- **`shared/`**: the vocabulary both sides agree on, such as task statuses and the shape of each API request and response. Written as [Zod](https://zod.dev) schemas, which give TypeScript types, validation and API documentation from one definition.
- **`server/`**: the API, built with [Express](https://expressjs.com). Read it in this order:
  1. `src/index.ts` starts everything.
  2. `src/app.ts` lists every step a request goes through.
  3. `src/http/route.ts` defines a route once and gets the Express handler, input validation and OpenAPI docs from it.
  4. `src/routes/` holds the endpoints: one file per resource (tasks, clients, projects, groups, tags). A route only describes the request and the answer, then calls a service.
  5. `src/services/` holds the rules: what happens when a task changes status, which client a project's task belongs to, and so on. Each function takes the database and plain values, so tests and other tools can use the same rules without going through HTTP. The MCP server in `src/mcp/` does: `endpoint.ts` is where AI apps connect, `read-tools.ts`, `write-tools.ts` and `project-tools.ts` hold the tools.
  6. `src/db/schema.ts` holds the tables, defined with [Drizzle ORM](https://orm.drizzle.team). `server/drizzle/` holds the SQL migrations generated from it, which the server applies on start.
- **`web/`**: the browser app, built with [React](https://react.dev) and [Vite](https://vite.dev). [Mantine](https://mantine.dev) provides the components, [React Router](https://reactrouter.com) the pages, and [TanStack Query](https://tanstack.com/query) loads data from the API and keeps it fresh. Start at `src/main.tsx`, then `src/router.tsx`. After that:
  - `src/pages/` has one file per page.
  - `src/api/` has a small hook for each API call, such as `useTasks()` or `useUpdateTask()`. Pages never call `fetch` themselves.
  - `src/components/` has the pieces pages share. `components/tasks/` holds the task list, the task side panel and its editors.
  - `src/lib/` has helpers with no screen of their own, such as date formatting.

Outside the packages, `e2e/` has the smoke tests that click through the app in a browser ([Playwright](https://playwright.dev), set up in `playwright.config.ts`), and `scripts/` the scripts behind `npm run dev` and `npm start`.

In development, Vite serves the web app on port 5310 and forwards every `/api` request to the API server on port 4320. With `npm start`, the API server serves the built web app itself, so there is only one port.

### Branches and versions

- `master` holds the latest release. `develop` collects the work for the next one.
- Each piece of work gets its own branch from `develop`, named like `fix/alert-times` or `feature/my-day`, and goes back into `develop` through a pull request.
- A release raises the version in every `package.json` (the root and the three packages, so they stay the same) and adds a section to [CHANGELOG.md](CHANGELOG.md). Then `develop` is merged into `master`.

### Changing the database

1. Edit `server/src/db/schema.ts`.
2. Run `npm run db:generate`. This writes a new SQL file to `server/drizzle/`. Read it to see exactly what will change.
3. Restart the server. It applies the new migration to your database.

Commit the schema change and the migration together.

A migration can also change data, for example to fill a new column. Add the SQL at the end of the generated file, after a `--> statement-breakpoint` line, as `0006_built_in_clients.sql` does. `server/test/migrations.test.ts` shows how to test it: the database is migrated up to just before it, the test adds data as it was then, and checks what the migration did.

## Security

There's no login yet, so the server only accepts connections from this computer (`127.0.0.1`) and only answers requests addressed to `localhost`. Don't change `HOST` in `.env` to share it on a network until the app has logins.

The MCP server follows the same rules, and also refuses requests from other web sites open in your browser. Any program on this computer can use it, as it can the API.

The terminal runs commands as you, so it's stricter still. It only opens from this app's own page on this computer, whatever `HOST` says: the connection must come from this computer, be addressed to `localhost`, and come from the app's page (other web sites open in your browser can't connect). The terminal host only answers this server, which proves itself with a secret kept in a file only you can read.
