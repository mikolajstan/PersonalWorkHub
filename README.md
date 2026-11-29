# Personal Work Hub

A local personal dashboard for managing projects, clients and everyday tasks. It runs on your own computer, in the browser, on macOS, Windows or Linux.

What it does, and why, is described in [docs/spec.md](docs/spec.md). All three steps of the first version are done: tasks (with checklists, subtasks, tags and their history), clients, projects, passports, alerts, the dashboard and settings all work.

Nothing is ever deleted: tasks are cancelled, and groups, clients, projects and tags are marked as deleted and can be restored (turn on **Show deleted**).

## Getting started

You need [Node.js](https://nodejs.org) 22.22 or newer (the current LTS version is best) and Git.

```bash
git clone https://github.com/mikolajstan/PersonalWorkHub.git
cd PersonalWorkHub
npm install
npm run dev
```

Then open **http://localhost:5310**. The API documentation is at **http://localhost:5310/api/docs**.

`npm run dev` starts two programs side by side, and their output is labelled `[api]` and `[web]`. Saving a file reloads the page or restarts the API on its own. Stop both with `Ctrl+C`.

The commands are the same on Windows (PowerShell or Command Prompt) and macOS.

### Everyday use

```bash
npm start
```

This builds the web app and serves everything from one program at **http://localhost:4310**. It's lighter than `npm run dev` and doesn't reload when files change, so use it when you're using the app rather than working on it.

Alerts only come while the app is open in a browser tab, so keep it open while you work (a pinned tab is handy). To get them as notifications from your computer, even when the tab is hidden, open **Settings** and click **Turn on notifications**. The tab's title shows how many tasks need you today, like `(3) Work Hub`.

## Commands

| Command               | What it does                                                               |
| --------------------- | -------------------------------------------------------------------------- |
| `npm run dev`         | Development mode: API on port 4310, web app with live reload on port 5310. |
| `npm start`           | Builds the web app, then serves the app and the API on port 4310.          |
| `npm run demo`        | Like `npm run dev`, on a separate database full of made-up demo data.      |
| `npm run demo:studio` | Like `npm run db:studio`, on the demo database.                            |
| `npm test`            | Runs the automated tests.                                                  |
| `npm run typecheck`   | Checks the TypeScript types in every package.                              |
| `npm run format`      | Formats every file with Prettier.                                          |
| `npm run db:generate` | Creates a migration after you change `server/src/db/schema.ts`.            |
| `npm run db:studio`   | Opens Drizzle Studio, a browser tool to look at and edit the database.     |

## Settings

Defaults work out of the box. To change them, copy `.env.example` to `.env` and uncomment the lines you need: the port, where the database file lives, or extra host names allowed to reach the server.

## Your data

Everything is stored in one file: `data/workhub.sqlite`. It's ignored by Git, so it never ends up on GitHub. To back it up, stop the app and copy the file. To start over, stop the app and delete it.

### Demo data

To see the app full of tasks without touching your own data:

```bash
npm run demo
```

This fills a separate file, `data/demo.sqlite`, with made-up clients, projects and half a year of tasks, then starts the app on it at **http://localhost:5310**. Each run builds it again from scratch, so the dates always fit today and anything you change in the demo is thrown away. Stop it with `Ctrl+C`; `npm run dev` brings back your own data. The script is `server/scripts/demo.ts`.

To browse the demo database's tables while it runs, run `npm run demo:studio` in a second terminal. (`npm run db:studio` always opens your own database.)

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
  5. `src/services/` holds the rules: what happens when a task changes status, which client a project's task belongs to, and so on. Each function takes the database and plain values, so tests and future tools (an MCP server, an import script) can use the same rules without going through HTTP.
  6. `src/db/schema.ts` holds the tables, defined with [Drizzle ORM](https://orm.drizzle.team). `server/drizzle/` holds the SQL migrations generated from it, which the server applies on start.
- **`web/`**: the browser app, built with [React](https://react.dev) and [Vite](https://vite.dev). [Mantine](https://mantine.dev) provides the components, [React Router](https://reactrouter.com) the pages, and [TanStack Query](https://tanstack.com/query) loads data from the API and keeps it fresh. Start at `src/main.tsx`, then `src/router.tsx`. After that:
  - `src/pages/` has one file per page.
  - `src/api/` has a small hook for each API call, such as `useTasks()` or `useUpdateTask()`. Pages never call `fetch` themselves.
  - `src/components/` has the pieces pages share. `components/tasks/` holds the task list, the task side panel and its editors.
  - `src/lib/` has helpers with no screen of their own, such as date formatting.

In development, Vite serves the web app on port 5310 and forwards every `/api` request to the API server on port 4310. With `npm start`, the API server serves the built web app itself, so there is only one port.

### Changing the database

1. Edit `server/src/db/schema.ts`.
2. Run `npm run db:generate`. This writes a new SQL file to `server/drizzle/`. Read it to see exactly what will change.
3. Restart the server. It applies the new migration to your database.

Commit the schema change and the migration together.

## Security

There's no login yet, so the server only accepts connections from this computer (`127.0.0.1`) and only answers requests addressed to `localhost`. Don't change `HOST` in `.env` to share it on a network until the app has logins.
