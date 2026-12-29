# Changelog

What changed in each version of Personal Work Hub, newest first. The version number is in `package.json` (and in each package's own `package.json`), and the API reports it at `/api/health`.

Versions follow [semantic versioning](https://semver.org). Since 1.0.0 the first number goes up for a change that needs something from you, such as an API change that breaks a script or an agent, or a step to take by hand. The middle number goes up for new features, and the last one for fixes and small improvements.

How a release is made:

1. Work happens on a branch cut from `develop`, such as `fix/...` or `feature/...`, and goes back into `develop` through a pull request.
2. Each release raises the version and adds a section here.
3. When `develop` is ready, it's merged into `master`.

## 1.16.0 (2026-12-29)

### Added

- **Initialize project** on a client's page, beside _Add project_: say what you want to build, and an agent plans the project with you in the terminal. It asks about everything that isn't clear, leaves the important choices to you, and writes a proposal. Once you approve it, it creates the project with its passport, its folder, and its tasks in the order to do them. It always runs on Opus, at extra effort.
- **Project setup instructions** in Settings (App tab): what that agent is told. They're the app's built-in text until you change them.
- **Three more tools for agents:** `create_project`, `update_project` (which keeps the passport details it isn't sent) and `order_tasks`. The projects agents add and change are in the server log.
- **Tasks can be placed right after another one:** `order_tasks`, and `after` in `POST /api/tasks/order`. The tasks below move down to make room.

### Changed

- **A task's chat keeps the effort it was started with** when it's resumed.

## 1.15.4 (2026-12-25)

### Added

- **A prompt for a new chat in the terminal.** The New chat page has a field for the first message, which claude gets as it starts.

### Fixed

- **Folder suggestions in Send to agent.** _Folder_ and _Also give it access to_ suggest the terminal's usual folder and the ones used before, as the New chat page does.
- **Send to agent no longer opens another tab** while the terminal is in a window of its own, as it did in an app wrapper.
- **One send starts one chat.** With two terminal pages open, or a second request while the chat was still starting, a task could get two chats working on it in the same folder.

## 1.15.3 (2026-12-25)

### Fixed

- **_Put under a task…_ in the task panel,** not only in the batch actions: it makes a task a subtask of a new or an existing task. A subtask has _Change parent task…_ and _Take out of its task_.
- A long title in the list of tasks to put under no longer cuts off the _Put here_ button.

### Changed

- **The task panel's buttons are in an _Actions_ menu:** My day, and putting under or taking out of a task. _Send to agent_ stays a button of its own, and so does My day: a round sun beside _Actions_, yellow while the task is on My day and grey otherwise. The sun in the task list is yellow too, not orange, and the robot there (_Send to agent_) is blue, a deep one in Liquid Glass's dark mode.
- **The glow under text edited in place is light blue in dark mode,** not white: titles, names, checklist steps and notes' labels.
- **The sun changes as soon as you click it,** without a spinner while the change is saved.
- The title is as wide as the panel, with more room above and below it, _Actions_ sits at the right edge, and the status is as tall as the buttons beside it.

## 1.15.2 (2026-12-25)

### Fixed

- **A click anywhere on a task's row opens it.** Only the title and the line under it did, so on a task with nothing but a title most of the row did nothing. The checkbox, the status, mark as done, the timer, My day, send to agent, the subtasks arrow and tags still do only their own thing.

## 1.15.1 (2026-12-25)

### Fixed

- **The dev server has its own log files.** `npm run dev` wrote to the same files as `npm start`, with nothing saying which line was about which data. It now writes `data/logs/workhub-dev-YYYY-MM-DD.log`, with `DEV` after the time on each line, and deletes only its own old files. Lines already written to the shared files stay there.

## 1.15.0 (2026-12-24)

### Added

- **Batch actions:** tick several tasks in a list and change them together, in a box at the bottom of the window: status, priority, My day or _An agent can do this_.
- **Send several tasks to one agent:** it does them one after another in one chat, in the order you set. Each task's prompt can be changed there or planned first, and shared instructions count for all of them.
- **Group tasks under a parent:** _Put under a task…_ makes the selected tasks subtasks of a new or an existing task, and _Take out of their task_ undoes it.
- **A subtask's due date on its parent:** a task shows its earliest open subtask's due date and is sorted by it. The API has it as `effectiveDueDate`.

### Changed

- **Task rows:** a checkbox at the start, the circle that marks a task done at the end, and the timer, My day and agent buttons at the right edge under them, lined up whatever the status's length. The buttons glow under the pointer.
- **Send to agent** opens a window that can be moved and resized, and leaves the page sharp and usable.
- **The first entry of a _Starting prompt_ note is the prompt.** _Send to agent_ shows and edits that entry instead of adding one, and the agent reads the later entries as corrections. Before, the newest entry was the prompt.
- **Buttons look the same everywhere:** the ones that end a form are at the right edge of its box, or at the left when it has none, with the same room above them and the same size. Every pop-up that adds something has a Cancel button. The rules are in [docs/buttons.md](docs/buttons.md).
- **Text edited in place** has a soft glow instead of a border and a pencil.

### Fixed

- _Expand all_ only shows when two or more entries are shortened, and a time entry can still be folded on its own after it.
- The box of a new note is as wide as the notes under it, and a new checklist step looks like the others.
- A note entry lines up with its note's label, and its date has some space under it.

## 1.14.2 (2026-12-23)

### Fixed

- `Escape` closes the day picker in Safari too, where it did nothing or closed the whole task panel.

## 1.14.1 (2026-12-23)

### Fixed

- `Escape` in the form that adds or corrects time now leaves the field (the hours or the note) and keeps the form open; _Cancel_ closes it.
- `Escape` now closes the day picker.

## 1.14.0 (2026-12-23)

### Added

- **One time entry's long note** can be unfolded on its own, and after _Show all_ a link goes back to the latest entries.
- **More ways to close the task panel:** click the open task again in the list, or empty page beside the panel.
- **Escape leaves any text field**, so the next one closes the panel. A half-written note entry stays.

### Changed

- **A time entry's note field grows** with its text, in the form that adds or corrects time.

## 1.13.1 (2026-12-23)

### Changed

- **The time tracked is beside the _Time_ title**, and the timer's button stays in the same place whether the section is folded or not.

## 1.13.0 (2026-12-23)

### Added

- **The task panel's sections can be dragged by their titles** into the order you like, kept for each task on its own.

### Changed

- **The sections start in a new order:** Checklist, Subtasks, Time, Notes, History.
- **A note's drag grip is on its right.**

## 1.12.1 (2026-12-22)

### Changed

- **The passport and projects boxes fold at any width**, and what you folded is remembered.
- **The classic look's fields have the same room** between label, hint and box.

## 1.12.0 (2026-12-22)

### Added

- **Client and project pages adapt to a narrow space**, such as with the task panel open: one column, with the passport and projects folded above the tasks.

## 1.11.0 (2026-12-22)

### Added

- **Folded sections say more.** _Notes_ counts its entries, and a folded _Time_ still shows the timer and the total.

## 1.10.1 (2026-12-22)

### Changed

- **The newest note is at the top** of a task, with _Add a note_ above the notes, and a note's entries are newest first again.
- **The side menu collapses to a thin strip of icons** instead of going away.
- **In the Liquid Glass look, every field has more room** between its label, hint and box, with the labels moved in from the rounded corners.

## 1.10.0 (2026-12-22)

### Added

- **The side menu can be hidden and resized.** A button by the app's name hides it and brings it back, and its right edge can be dragged (180 to 360 px, a double-click goes back to the usual width). Both are remembered.
- **Unfolded notes stay unfolded** when you look at another task and come back, and so does _Expand all_ on a task's time.
- **Expand or collapse one note:** a note with two or more entries has its own button.

### Changed

- **A note's entries read from the oldest down**, with the box for a new one under them.
- **_Expand all_ and _Collapse all_ are buttons**, no longer links in plain text.
- **The fields of a new note have more room**, and the label says which names _Send to agent_ takes its prompt from.

## 1.9.0 (2026-12-22)

### Added

- **Keys that fold and unfold the open task's sections.** Hold `Option+D` (`Alt+D` on Windows and Linux) and press `↓` to unfold Details, `↑` to fold it or `→` to switch it. `S`, `C`, `N`, `T` and `H` do the same for Subtasks, Checklist, Notes, Time and History. You can also let go first and press the arrow within a second. It's `Option` because macOS keeps `Ctrl` with the arrows; other keys can be given in Settings.

## 1.8.1 (2026-12-22)

### Changed

- The search bar's four keys (tasks, clients, projects, pages) are `Ctrl+1` to `Ctrl+4` on a Mac too, since browsers keep `Cmd+1` to `Cmd+9` for their tabs, and can be changed in Settings.
- The keys in Settings and in the list of shortcuts now all have the same size, font and spacing.

## 1.8.0 (2026-12-22)

After updating, run `npm install`: the search bar needs new packages (`@ui-sdk/core` and `@ui-sdk/react`).

### Added

- **A new search bar.** The Liquid Glass GlassSearch component: a glass field, with tasks, clients, projects and pages as droplets beside it. `Cmd+1` to `Cmd+4` (`Ctrl+1` to `Ctrl+4`) look in one of the four alone. Open tasks are listed before closed ones.
- **Shortcuts that go to a page.** `Ctrl+Shift+T` goes to Tasks and `Ctrl+Shift+C` to Clients, from a text field too; it's the `Ctrl` key on a Mac as well. My day, Dashboard, Review and Settings can be given keys in Settings (they have none at first). They do nothing while the New task panel is open. Outside a Mac, browsers keep `Ctrl+Shift+T` for themselves, so give Tasks other keys there.

### Changed

- The search bar (the command bar until now) opens with `Cmd+/` (`Ctrl+/`) instead of `Cmd+K`.
- What you opened lately now shows after picking a kind (`Cmd+1` for tasks, `Cmd+2` for clients, `Cmd+3` for projects), rather than at once.
- `@mantine/spotlight` is no longer used.

## 1.7.1 (2026-12-22)

### Fixed

- `Escape` now leaves the search box on the Tasks page and keeps its text, so shortcuts such as `Shift+T` work again without the mouse, and the down arrow goes from the search to the first task.

## 1.7.0 (2026-12-22)

After updating, run `npm install`: the command bar needs a new package (`@mantine/spotlight`).

### Added

- **A command bar.** `Cmd+K` (`Ctrl+K` on Windows and Linux), or the magnifying glass in the top bar, opens a box that goes to any task, client, project or page. It finds tasks the way the Tasks page's search does, done and cancelled ones included, and clients and projects by any part of their name, with or without Polish letters ("lodz" finds "Łódź"). Before you type, it lists what you opened lately, a few actions (new task, open the terminal, switch to light or dark) and the pages. With a text typed, it can also start a new task with that title, or show all matches on the Tasks page.
- **Keyboard shortcuts.** `Shift+T` opens a new task, as the page's own button would. `/` goes to the search on the Tasks page. The up and down arrows highlight tasks in a list, and `Enter` opens the highlighted one; with a task open beside the list, the panel follows the arrows. On the highlighted task, or else the open one, `Shift+C` changes the status, `Shift+S` starts or stops the timer, and `Shift+M` puts it on My day or takes it off. `Shift+/` shows them all, and `Escape` closes a panel or pop-up. They do nothing while you type in a field or in the terminal, except for `Cmd` and `Ctrl` combinations, which work in fields too.
- **Your own keys.** Settings (App tab, _Keyboard shortcuts_) changes the keys of each shortcut, or switches it off. They're kept in this browser, like the look, so each computer has its own.

### Changed

- A row picked up with the keyboard to reorder the list is picked up with `Space` only. `Enter` used to do it too, and now opens the task.

## 1.6.1 (2026-12-22)

### Fixed

- A test of the backups failed now and then, when a second passed between two readings of the clock. Nothing in the app changed.

## 1.6.0 (2026-12-22)

### Added

- **An MCP server, so claude has tools for your tasks** instead of `curl` calls: read a task with its client's and project's guidelines in one go, find tasks, clients and My day, add and update tasks, write notes, tick checklist steps, start and stop timers. Other AI apps can use it too. It's part of the app, at `http://127.0.0.1:4310/mcp`, and can't delete anything or change the settings.
- **Chats in the app's terminal have the tools by themselves**, new and resumed ones, for the data of the app they're in. Send to agent tells the agent to use them.
- **Connect claude and other AI apps**, a card in Settings (App tab): the command for claude in any other terminal, the config for Claude Desktop and the address for other apps, ready to copy. **Modules** has a switch for the MCP server (on at first; migration 0021).
- **In the API:** `mcpEnabled` in `GET` and `PATCH /api/settings`, and `GET /api/mcp`.

### Changed

- **The built-in agent guidelines use the tools**, with the API as the way without them, and have a new part, _What to hand to Haiku_: the agent gives Work Hub updates, commits, pushes and pull requests to a Haiku subagent, and reads the task itself. If you changed the guidelines in Settings, yours stay as they are: copy the parts you want, or go back to the built-in text.
- Changes made by another AI app through the MCP server count as an agent's in the change log and in time entries, named `mcp-agent` and the app's name.

## 1.5.0 (2026-12-21)

### Added

- **Choose the agent's model.** The New chat page in the terminal and the Send to agent pop-up have a **Model** field: Opus, Sonnet or Haiku, or claude's own default (the choice at first). A small task needs no more than Haiku or Sonnet. The chat starts with `claude --model`; a chat that's resumed keeps the model it ran on. The terminal's `open` message takes `model` for it.
- **Trust this folder.** A box on the New chat page and in the Send to agent pop-up (off each time) marks the folder, and the extra ones, as trusted in claude's own settings (`~/.claude.json`, or `CLAUDE_CONFIG_DIR`) before the chat starts, so claude doesn't ask "Is this a directory you trust?". Nothing else in that file is changed. The terminal's `open` message takes `trust` for it.
- **Extra folders in the Send to agent pop-up.** **Also give it access to** adds folders the agent may read and change (`claude --add-dir`), next to the folder it starts in, like the New chat page already did.

## 1.4.2 (2026-12-21)

### Added

- **Plan first in the Send to agent pop-up.** A box under the prompt asks for the agent's plan before anything is done, even when the prompt note says to go ahead: the agent reads the task and the note, writes its plan as a note labelled _Plan_ (a new entry in it if there is one), and waits for your approval. It's off each time you open the pop-up. With no prompt it's ticked and can't be changed, since the agent plans then anyway. The terminal's `open` message takes `plan` for it.

### Fixed

- The `server` and `web` packages said 1.4.0 while the others said 1.4.1. All four, and `package-lock.json`, now have the same version.

## 1.4.1 (2026-12-21)

### Changed

- **The note decides what the agent does.** Send to agent no longer asks for a mode (plan first, start right away, only type the prompt), and no longer types a draft: what the agent does, and where it waits for you, is what the task's prompt note says ("build a fix, test it, and wait for my approval before committing", "make a plan and wait for my approval"). The pop-up is the prompt and where the chat starts.
- **A note labelled _Initial prompt_ counts as the prompt**, like _Starting prompt_: the pop-up shows its newest entry and adds to it, and the agent reads either.
- **A task with no prompt note is planned first.** The agent reads it, writes its plan as a note labelled _Plan_, and waits for your approval before changing anything. Before, that was the default mode, and a prompt without a mode of its own was still planned first.
- The terminal host is as it was before 1.4.0 again: it no longer has the code that typed a draft into claude's input box. The terminal's `open` message lost its `mode`.

## 1.4.0 (2026-12-21)

### Added

- **Send to agent.** A **Send to agent** button in a task's panel, and a robot button on its row beside the timer's, starts a claude chat on the task in the terminal. A pop-up asks what the agent should do: the **Starting prompt**, kept as a note with that label on the task (the pop-up creates it, and shows its newest entry for a last edit; another prompt adds an entry, so earlier ones stay). The mode is **Plan first** (the default: the agent writes a _Plan_ note and waits for your go in the chat), **Start right away**, or **Only type the prompt**, which types it into claude's input box for you to read and send. The pop-up also marks the task _An agent can do this_ when it isn't.
- **A work folder** for each client and project, in the passport: where an agent starts when one of its tasks is sent to it. A project's folder wins over its client's; without either, the chat starts in the terminal's usual folder, or in a folder typed in the pop-up.
- **The task keeps its chat.** Sending the task again continues the same claude chat, from the same folder, unless you choose **Start a new chat instead**; the panel shows **Open the agent's chat**. When that chat is open already, the terminal switches to it, and says the prompt wasn't sent again.
- **In the API:** `workFolder` on clients and projects, `agentChat` on `GET /api/tasks/{id}`, and `taskId`, `mode` and `newChat` in the terminal's `open` message. The chat a task was sent to is kept in a new table (migration 0020, numbered after the one for the review of past days).

### Notes

- The agent's first message is one line, and doesn't carry the prompt: it says to load the guidelines (the `work-hub-task` skill, or the API calls it makes, so it also works in a client's folder where the skill isn't), and to read the _Starting prompt_ note. That keeps the prompt free of the one-line limit of a shell, and in the task's history.
- The terminal host keeps running through server restarts, so after an update the new "Only type the prompt" mode works once the app has been stopped (Ctrl+C) and started again.

## 1.3.2 (2026-12-21)

### Added

- **The review summary's request can be changed in Settings.** _Summarize with agent_ always sent the agent the same request: how to group the tasks, what to put under each heading, in English and in Markdown. It now has its own card in Settings (App tab, _Review summary request_). _Edit_ opens the text in a box, an empty text or _Use the built-in text_ goes back to the app's own, and the card says when it's the built-in one. The range's tasks, time entries and notes are still added under your text every time. The API has it too: `reviewSummaryPrompt` and `reviewSummaryPromptDefault` in `GET` and `PATCH /api/settings`.

### Changed

- **Migration 0019** adds the column for it (`review_summary_prompt`, empty until you change the text). It runs when the app starts, after the usual `-before-update` copy of the database.

## 1.3.1 (2026-12-21)

### Changed

- **The review's summary names tasks by their title.** It used to write things like "#146 is in progress", which says nothing a day later. The request to the agent now asks for the title with the number after it ("Author protection (#146) is in progress"), and a few words on what the task is about when its title is short or unclear.

## 1.3.0 (2026-12-21)

### Added

- **Review.** A new page that shows what you worked on in a range of days, from the time you tracked and the notes you wrote. It starts on yesterday; buttons pick today, yesterday, this or the previous week, this or the previous month, and a picker any other days. The range is in the address, so a reload or a link keeps it. A line of numbers sums it up (time tracked, tasks with time, entries, tasks finished, notes), with a chip for each day, so a day with nothing tracked is plain to see.
- **A card for each task.** By default the tasks that had time tracked are listed with the latest entry first, each with its time entries (what was done, when and for how long, and whether an agent tracked it) and the notes written in the range. The latest three entries show, and a button shows the rest. **By client** puts the same cards under their clients, with a time for each; **Expand all** shows everything in full. A task with only notes, or finished, cancelled or planned on My day without time tracked, is in a folded section under the list. A task planned on My day on days of the range has a sun mark.
- **Summarize with agent.** Sends the range's entries and notes to haiku, a small model, with a fixed request to group the tasks and write a short summary. It comes in a pop-up, so the list stays as it is, with _Copy as Markdown_ and _Write it again_. It runs the `claude` command on your computer once, with no tools, and nothing is saved. `SUMMARY_COMMAND` and `SUMMARY_MODEL` in `.env` change the command and the model.
- **In the API:** `GET /api/review` gives the same review for any range (`from`, `to`, `timeZone`), so an agent can read it too, and `POST /api/review/summary` writes the summary. No migration: the review only reads what is already stored.

## 1.2.0 (2026-12-21)

### Added

- **My day.** A page for the tasks you plan to do today, and nothing else, so you aren't distracted or overwhelmed by the whole list. You choose them by hand: the **sun** button on a task's row (it shows when the pointer is over the row, and stays filled while the task is on My day), the **Put on My day** button in the task's panel, the new **Also put it on My day** box in the New task panel (ticked when you open the panel from My day), or **Add tasks** on the page, which searches the open tasks and adds the ones you pick. The page has **its own order**, set by dragging a row (or with the keyboard: focus it, Space, an arrow, Space), separate from the order on the Tasks page; new tasks go to the bottom. It has nothing to do with due dates.
- **Unfinished tasks stay.** A task stays on My day until it's done or cancelled, or you take it off, so what you didn't finish yesterday is still there today, marked _Since yesterday_ or _Since Thu 17 Dec_. A task you finish today stays under _Finished today_ until the day is over, then drops off. A task finished on an earlier day and opened again doesn't come back by itself. The days are the calendar days on the computer the app runs on.
- **In the API:** `myDay` on `POST /api/tasks` and `PATCH /api/tasks/{id}` puts a task on My day or takes it off (a done or cancelled task is refused, `task_closed`), every task has `myDaySince`, `GET /api/my-day` lists the day's tasks in their order, and `POST /api/my-day/order` sets the order. The days each task was planned are kept in a new table (migration 0018), for the review of past days.

### Changed

- The test that checks the update's backup no longer re-runs the latest migration to make one wait, which a table-creating migration can't survive. It builds a database that is one migration behind instead, so new migrations can't break it.

## 1.1.2 (2026-12-21)

### Changed

- A test now fails when two files in the project have names that differ only in upper and lower case (`npm test`, so also in CI). That is what broke the app in 1.1.0 on a Mac and on Windows, while it still worked on Linux, so the next one is caught before it is merged.

## 1.1.1 (2026-12-20)

### Fixed

- The app didn't build on Windows, and wouldn't on a Mac either: two files, `MorningSummary.tsx` and `morningSummary.ts`, had names that differ only in upper and lower case, which those systems treat as the same file. The second one is now `summaryLines.ts`.

## 1.1.0 (2026-12-20)

Batch 3 (collective) from the polish and ideas brief: the small additions, on one branch.

### Added

- **Automatic backups.** While `npm start` runs, a copy of the live database is saved once a day in `data/backups` (with SQLite's `VACUUM INTO`, which gives a whole copy even while the app is writing), named by date and time, such as `workhub-2026-12-20-213015.sqlite`. Copies older than 14 days are deleted, but the newest one always stays; the number of days is a setting. A copy is also saved **before an update changes the database** (when the app starts with migrations still to run), named `...-before-update.sqlite`, so you no longer need to copy the file by hand before updating. Settings > App has a new **Backups** card: where the copies are, the latest ones, a **Back up now** button, the days to keep them, and how to restore one. The dev database gets no daily copies (it's a copy already), but Back up now works there too, with its own names (`workhub-dev-...`), and its copies never mix with the live ones. `BACKUP_DIR` in `.env` moves the folder, and an empty one turns backups off. The API has `GET /api/backups` and `POST /api/backups`, and `backupRetentionDays` in `/api/settings`.
- **Morning summary.** The first time you open the app each day, one pop-up at the top right says what needs you: how many tasks are due today, overdue and stuck, and any timer still running from an earlier day (clicking a line opens that list or task). Nothing shows on a day with nothing to report. It can be switched off in Settings > App (per browser), where _Show it now_ shows it on demand.
- **Quick links in the task panel.** The domain of the task's project and client, and every passport detail that is a web address (an admin panel, a repository, a staging site), show as small buttons at the top of the panel's details, and open in a new tab. Details that aren't addresses, such as "Hosting: OVH", stay in the passport.
- **Tags are links.** Clicking a tag on a task's row, or in its panel's details line, opens the task list filtered by that tag.

### Changed

- The smoke tests (`npm run test:e2e`) also check the backups card, the quick links, a tag link and the morning summary.

### Fixed

- The server's unit tests no longer open `data/workhub-dev.sqlite`: a test that acts as `npm run dev` now gets an in-memory database too.

### Database

- Migration `0017_backup_retention` adds the days to keep backups to the settings (14). The app saves a copy of your database before it runs.

## 1.0.0 (2026-12-20)

The first stable version: the task list now replaces the Reminders app for everyday work. It's the same app as 0.29.0, with nothing new of its own. It closes Batch 2 from the polish and ideas brief, which followed the 0.26.5 pre-release.

What came since 0.26.5, in short (the sections below have the details):

- **The task panel sits beside the list** on a wide window, with a width you drag (0.28.0).
- **Pages load when you first open them**, and `npm start` builds only when the code changed (0.27.0).
- **A linter** (`npm run lint`) and **smoke tests in a browser** (`npm run test:e2e`) run in CI with the other checks (0.27.0, 0.29.0).

There are no database changes since 0.26.5, so nothing runs on your data when you start 1.0.0.

## 0.29.0 (2026-12-20)

### Added

- **Smoke tests in a real browser** (`npm run test:e2e`, with [Playwright](https://playwright.dev)): every page opens without errors, a task is added from the New task panel, its timer starts and stops with a note, and on a wide window the task panel sits beside the list and switches tasks. They start their own server on port 4330 with an empty in-memory database, so they never touch your data. CI runs them in Chromium on Linux, and keeps the report when one fails. To run them on your computer, install the browser once with `npx playwright install chromium`.

## 0.28.0 (2026-12-20)

### Added

- **The task panel sits beside the page on a wide window** (from 1,400 px), option A from the mock-ups. The page stays usable next to it: clicking another task shows that one in the panel, and the list marks which task is open. Drag the panel's left edge to make it wider or narrower (420 to 900 px, and never so wide that the page gets narrower than 520 px); the width is remembered in this browser, and a double-click on the edge goes back to 560 px. The × or Escape closes it, and the page takes the whole width again. On a narrower window, and on a phone, the panel still opens over the page. It works on every page, and in Liquid Glass it floats like the side menu.

## 0.27.0 (2026-12-20)

Batch 2 from the polish and ideas brief, toward 1.0.

### Changed

- **Pages load when you first open them.** Only the Tasks page comes with the app's main script. Clients, a client, a project, the Dashboard, Settings, the change log and the terminal page are each a file of their own, loaded the first time you open them. The script loaded at start shrank from 1.36 MB to 0.77 MB (all the code still adds up the same).
- **`npm start` builds the web app only when its code changed.** It keeps a fingerprint of the code it was built from (`web/dist/.build-fingerprint`) and skips the build when nothing changed, so a restart takes a moment instead of a build. `npm run build` still always builds.

### Added

- **`npm run lint`**, with [oxlint](https://oxc.rs): it catches likely bugs, including the React hooks rules (a hook called conditionally, an effect missing a dependency). CI runs it too. It's oxlint rather than ESLint because ESLint's TypeScript support doesn't work with TypeScript 7 yet.

### Fixed

- What the first run of the linter found: unused imports and a parameter, a server log helper named like a React hook (`useColor`, now `colorWanted`), and two lists (drag to reorder, task statuses) that reset their dropped order from an effect, which now just compare with the order they were dropped from.

## 0.26.5 (2026-12-20)

### Changed

- **A thin line between every entry of a note**, not only under the ones long enough for Show more (there, the button sits on that line). The last entry has none.

## 0.26.4 (2026-12-20)

### Fixed

- **A checklist step's grip lines up with its checkbox.** On a step that wraps onto more lines, the grip (⋮⋮) sat in the middle of the row while the checkbox stayed at the first line; now the grip, the checkbox and the × are level with the first line.

## 0.26.3 (2026-12-20)

### Fixed

- **Text edited in place keeps clear of its pencil.** A long checklist step (or title) ran under the pencil at its end; it now wraps before it.

## 0.26.2 (2026-12-20)

### Changed

- **Add time by hand starts at the hour you're in**: from its full hour to now (at 19:50, 19:00 to 19:50), or the whole hour before in the first quarter of an hour (at 20:05, 19:00 to 20:00), since time can't end in the future. Before, the times started empty, which Safari showed as 12:30 PM.
- **24-hour times and DD-MM-YYYY dates in the time form.** The times no longer follow the browser's AM/PM, and their clock lists hours and minutes (5 apart) to pick from. The day is picked on three reels, day, month and year, turned by scrolling or clicking, with Yesterday and Today buttons.
- **The time form takes two rows**: the day and the times, then the note across the whole width.
- **Fields edited in place no longer fill with colour under the pointer**: their rounded outline gets a little stronger instead, and the pencil says they can be edited.
- **Long checklist steps wrap onto more lines**, so a whole step can be read without clicking in and scrolling. The box for a new step wraps too.
- In the Liquid Glass look, the lists of hours and the date reels are solid, like the options of a select.

## 0.26.1 (2026-12-20)

### Changed

- **Back to the parent task.** A subtask opened from its parent's panel now closes (Escape, a click outside, the ×) back to the parent's panel instead of the whole list, one step back in the browser's history. Its header has a back arrow to the parent too. A subtask opened from the list still closes to the list.

## 0.26.0 (2026-12-20)

### Added

- **Drag to reorder, the same way everywhere.** Groups and tags in Settings, a task's checklist steps and notes, and a passport's details while you edit it now move by their grip (⋮⋮), like task statuses and tasks. The up and down arrows on groups are gone.
- **Tags have an order of their own** (migration 0016), the one set by dragging, which task rows and pickers follow too. Existing tags start in name order; a new tag goes last.

### Changed

- **The task panel's header holds the task**: its number, title and status, so they stay in view while the rest scrolls. The dates (created, started, in this status since, and Edit dates) moved to the bottom of the panel.
- **A clearer Details line**: the client and project in bold, as links to their pages, then the other details set apart by thin lines, and the priority at the right edge. With the section open, _Open <client>_ at its top right goes to the client's page.
- **Help pop-ups stay open while the pointer is on them**, so their text can be read or copied, and close shortly after it leaves.
- **Task statuses each sit in a soft box** again, inside their kind's section.
- **Show more on a long note entry** is a real button on a thin line under the text.
- **Fields edited in place show a small pencil** at their end, faint until the pointer is over them, so they read as editable at a glance.

### API

- Tags have a `position`; `PATCH /api/tags/{id}` takes one, and `GET /api/tags` lists them in that order.

## 0.25.2 (2026-12-20)

### Changed

- **Filters keep still while you pick.** In the Filters pop-up a field stays one line high however many values it holds, and its list always opens below it, so options no longer jump when the task list behind reloads. Option lists are nearly solid in the Liquid Glass look, so the fields under them don't show through. On a phone the filters open at once instead of sliding open.
- **Help pop-ups in the page's colours**, with a border, a shadow and more room around the text, instead of a tooltip in the opposite colours. They close as soon as the pointer leaves the "i".
- **Task statuses without nested boxes**: each kind is a heading with its statuses under it, separated by a thin line. A kind only gets an outline while a status is dragged over it.
- **The task panel**: the details are a _Details_ section like the others (folded, one line sums them up); _Checklist_, _Notes_ and _Time_ are separate sections, with _Expand all_ on Notes and on Time; the history is a timeline again, with the latest 5 changes and a button for the earlier ones.
- **The group's own client is a card again**, first in its group and framed in the group's colour.
- **In-place fields in the Liquid Glass look** read as plain text until the pointer is over them (a soft frosted patch), and get a ring in the app's colour while you type, instead of an underline.
- **A DEV badge** beside the globe on the dev data, instead of a yellow dot; the dot stays green while connected.
- The terminal's New chat panel is solid in the Liquid Glass look, so the open chat doesn't show through. Tag names in Settings all get the same width.

## 0.25.1 (2026-12-20)

### Changed

- **Statuses sit in one box per kind** in Settings → Tasks. Drag a status by its grip to reorder it, or into another kind's box to move it there; the box shows blue when the status may go there and red when it may not (a status that tasks have, or that has the star, stays in its kind). The up and down arrows and the Move to menu are gone.
- **A legend instead of the grey text.** The "i" next to _Task statuses_ explains the star, the hourglass and the grip, and what each kind means.
- **Agent rules (issue #20) are settled.** CLAUDE.md no longer says they are still to be agreed: the agent guidelines in Settings are the rules.

## 0.25.0 (2026-12-20)

### Changed

- **One Filters button on the Tasks page.** The search box takes the row, beside a _Filters_ button that counts the filters in use. It opens a pop-up with Group, Client, Project, Tags and Priority (on a phone, the panel opens under the button). The filters in use show as chips under the search; × on a chip drops it, _Clear all_ drops them all.
- **Several values per filter.** Pick several clients, projects, groups, tags or priorities: a task matches any of them. With two tags or more, _Match_ chooses whether a task needs any of them or all.
- **Filters are kept in the address**, such as `/tasks?clientId=3&priority=high&q=header`, so a reload, a bookmark or a link keeps them. The Tasks item in the menu clears them.

### API

- `GET /api/tasks` takes `priority`, `groupId`, `clientId`, `projectId` and `tagId` more than once (`?tagId=1&tagId=2`), and `tagMatch=all` for tasks with every tag listed. One value works as before.

## 0.24.1 (2026-12-20)

### Changed

- **The task panel in a new order.** Under the title and status, one line sums up the details: client and project, priority, due date, alert, tags, and marks for a CRM link and an agent. Click it to open the eight fields in place. Then come three sections that fold under their titles: **Subtasks**, **Checklist, notes and time** (in that order), and **History**, which starts folded. Which sections are open is remembered in this browser.
- **Notes and time entries are shortened.** A note entry longer than about four lines fades out, with _Show more_. A time entry's note stays on one line, and the whole note shows on hover. Only the latest 5 time entries show, then _Show all_. _Expand all_ on the section shows everything in full.

## 0.24.0 (2026-12-20)

Batch 1 of the December review: polish before the pre-release.

### Added

- **A connection globe in the top bar** instead of the _API connected_ badge. Its dot is green when connected, yellow on the dev data, red when the API can't be reached or the server runs another version (_Restart the server_), and grey while connecting, when the globe turns. Hovering it says what the dot means, with the error when the server can't be reached.
- **Task statuses grouped by kind** in Settings → Tasks: To do, In progress, Waiting, Done and Cancelled, each with a line on what it means to the app. A status no task has used yet moves to another kind with the arrows button, which replaces the kind list on each row.
- **API docs** is a card in Settings → App, instead of an item in the side menu.

### Changed

- **Everything new is added with a button**: _Add project_ on a client's page, _Add group_, _Add tag_ and _Add status_ in Settings open a small pop-up (a group's has its colour too, like on the Clients page), and _Add step_ in a checklist opens a box that stays open for several steps. The "press Enter" boxes are gone.
- **_An agent can do this_ is on** for a new task or subtask, unless switched off.
- **A status moved to another kind takes that kind's stuck mark**: off for To do, Done and Cancelled, on for In progress and Waiting. It used to keep the old one (API: `PATCH /api/task-statuses/{id}` with a new `category` and no `countsForStuck`).
- **The task panel's history is compact**: one line per change with its time on the right, the latest 5, and _Show all_ for the rest.
- **The group's own client is a small line** under the group's other clients on the Clients page, instead of a card of its own, which was mostly empty.
- **Larger section titles**: the sections of a task list (High, Medium...) and the groups on the Clients page.
- **Every page is as wide as the others** (at most 1,200 px), so the content doesn't shift between pages.
- **Shorter help texts** in Settings and on the dashboard: one line under the title, the rest behind an "i" next to it.
- **On a phone**, the top bar keeps one line (the light/dark switch is in the menu, and the terminal stays on larger screens), and the Tasks page's filters wait behind a _Filters_ button that counts the ones in use.
- **Liquid Glass**: text edited in place (a task's title, a note's label, checklist steps, names in Settings) is underlined instead of boxed, with a thicker line for titles.
- The spec's scope and roadmap are up to date.

## 0.23.0 (2026-12-13)

### Added

- **A Liquid Glass look.** _Settings → App → Look_ switches the app between _Classic_ and _Liquid Glass_: see-through frosted panels (top bar, side menu, cards, the task panel, menus) over a soft coloured background, Apple's blue, rounder corners and pill-shaped buttons. It works in light and dark, and the same card also picks light, dark or like the system. The choice is kept in this browser, so another computer keeps its own. It's a test: the styles are in `web/src/glass.css` and only apply while the look is on.

## 0.22.1 (2026-12-12)

### Changed

- **_Time spent_ shows the total.** The dashboard card adds up the time tracked on the tasks finished in the period and shows that, with how many tasks it was spent on, instead of the median per task. The ranges below still show how much each task took. In `GET /api/dashboard`, `durations.totalSeconds` replaces `medianSeconds` (#93).

## 0.22.0 (2026-12-12)

### Changed

- **The dashboard shows the time actually spent on tasks.** The _Time to finish_ card, which counted the days from a task's first move to In progress until Done, is now _Time spent_: the time tracked on each task finished in the period, its median, and how many tasks fell in each range, from under 15 minutes to over 8 hours. A subtask's time counts for the subtask, not again for its parent. Tasks finished with no time tracked are left out, and the card says how many. In `GET /api/dashboard`, `durations` now has `tracked`, `notTracked`, `medianSeconds`, and buckets with `minSeconds` and `maxSeconds` (it had `started`, `notStarted`, `medianDays`, `minDays` and `maxDays`) (#90).

## 0.21.1 (2026-12-12)

### Changed

- **An agent takes over the timer you started.** When you start a task's timer and then ask an agent to do the task, the agent guidelines now tell it to carry on with your timer instead of leaving it alone, and to stop it with a note of what it did when it finishes or waits for you. So the time you spent writing the request counts, and the timer doesn't keep running after the agent is done. Another agent's timer is still left alone. The same in the `work-hub-task` skill and [CLAUDE.md](CLAUDE.md).

### Fixed

- **Agent guidelines saved with the app's own text count as the built-in ones.** Guidelines changed in Settings before the same text shipped with the app now show as built-in, and follow the app's later updates, instead of staying a copy of their own.

## 0.21.0 (2026-12-12)

### Added

- **Settings has tabs**: **Clients** (groups), **Tasks** (task statuses, stuck tasks and tags) and **App** (notifications, modules, the server log, the change log and the agent guidelines), so the page isn't one long list any more. The open tab is in the address, `/settings?tab=tasks` (#67).
- **The change log** replaces the _Recent changes_ list at the bottom of Settings: a page of its own, `/settings/changes`, opened from the App tab. It lists every change to a task a page at a time (25, 50, 100 or 200), with the type of change and **who made it**: you in the app, an agent by the name in its User-Agent (`claude-agent (task #24)`), or another program such as curl. Filter it by days, type and who made it; the filters stay in the address (#67, and #78's leftover).
- **Each change to a task records who made it** (`sender` in the task's history and in `GET /api/task-events`), as the server log already said. Changes from before this version show _Not recorded_. `GET /api/task-events` takes `offset` for numbered pages, `since` and `until`, `kind` and `madeBy`, and its `total` counts what matches (#67).
- **A deleted client can be deleted permanently**, from its page, next to _Restore_, after asking: it goes for good with its passport, its projects, and its tasks (its own and those in its projects, with their subtasks), which must all be cancelled first. A group's own client can't be. API: `DELETE /api/clients/{id}/permanently` (`client_not_deleted`, `tasks_not_cancelled`, `built_in_client`) (#91).

### Changed

- **_Delete client_ asks first**, saying what happens, instead of deleting the client right away. It can still be restored afterwards (#91).

## 0.20.0 (2026-12-12)

### Added

- **Subtasks can be reordered by dragging**, under their parent in a list and in the task panel, among themselves and freely (nothing else sorts them). Both show the same order. `POST /api/tasks/order` takes the subtasks of one task as well as top-level tasks (not both at once: `different_parents`, which replaces `subtask_not_ordered`). A new subtask, or a task made a subtask, goes after the others, so it doesn't jump to the top once they've been reordered (#64).

### Changed

- **No more grip on task rows.** Since a task is dragged from anywhere on its row, the dots on its left (and their _Drag to reorder_ tip) are gone. Instead, a row lights up with a faint tint of the primary colour under the pointer, which differs from the grey band of subtasks shown under their parent and from the open task's stronger tint. The keyboard still reorders: Tab to the row, then Space and the arrow keys (#64).

## 0.19.0 (2026-12-12)

### Added

- **Time tracking.** Each task keeps the time spent on it, as entries: a stretch of work with its start, end and a short note of what was done (#84).
  - **The timer** (#86): a button on the right of each open task in a list (shown when the pointer is over the row, always on a phone) and in the task panel starts it; while it runs, it shows the time so far, and stopping it asks what was done, for the entry's note. Each task has one timer; several tasks' timers can run at once. Closing a task stops its timer.
  - **The panel's _Time_ section** (#86): the total, the subtasks' time, and each entry, newest first, with its note. An entry can be corrected or deleted (with Undo, and from the bell), and time can be added by hand afterwards: a day, from, to, and a note. A list row shows a task's time under its title.
  - **Behind it** (#85): a table of its own, `time_entries`, rather than columns on the task, since a task has any number of entries, each with its own times and note. A running timer is an entry without an end, at most one per task. The API: `POST /api/tasks/{id}/timer`, `POST /api/tasks/{id}/timer/stop`, `POST /api/tasks/{id}/time-entries`, `PATCH /api/time-entries/{id}`, and `DELETE` and `/restore`. Each task carries `trackedSeconds` and `timerStartedAt`, and `GET /api/tasks/{id}` its `timeEntries`. The history records the timer and changes to the time.
  - **Agents time their work** (#87): the agent guidelines, the `work-hub-task` skill and [CLAUDE.md](CLAUDE.md) tell an agent to start a task's timer when it starts work, and to stop it with a note of what it did when it finishes or waits for the user, before it ends its turn. An entry an agent makes names it (from its User-Agent), and the panel marks it.

### Changed

- **A task is dragged from anywhere on its row**, not only by the handle shown on hover. With a mouse, the drag starts once the pointer has moved a few pixels, so a click still opens the task or presses a button in the row, and a drop doesn't open it. On a phone, the row is pressed and held first, so a swipe still scrolls the list. The handle stays, for the keyboard (Space and the arrow keys) (#64).

### Fixed

- **Reordering tasks no longer changes when they were last updated.** Every task a drag renumbered got a new `updatedAt`, and the first drag numbers all top-level tasks, so they all looked updated at that moment, which spoiled the _Updated_ sort (#64).

## 0.18.1 (2026-12-12)

### Fixed

- **Agents see the subtasks marked for them.** The call the agent guidelines and [CLAUDE.md](CLAUDE.md) give for listing an agent's work, `GET /tasks?view=open&agentAllowed=true`, left out subtasks of open tasks, so a subtask marked _An agent can do this_ under a parent that isn't marked never showed up. It now adds `includeSubtasks=true`. The API's description of `agentAllowed` says so too, and the spec says such a subtask counts even when its parent isn't marked.

## 0.18.0 (2026-12-11)

### Added

- **The search finds more.** Besides titles and notes, it looks at the task's number (`42` or `#42`), client, project, tags, status, priority, CRM link and external id, due date and alert. Dates work as stored (`2026-12-15`, `12-15`) or as you'd write them (`15.12`, `15.12.2026`, `15 Dec`, `15 Dec 2026`). Every word has to match somewhere, so `garett waiting` finds Garett's waiting tasks; a search that found a task before still does. The search box's tooltip says what it looks in (#83).

### Changed

- **The terminal window resizes from any edge or corner**, not only the bottom-right one. Dragging the left or top edge moves that edge and keeps the opposite one in place. It stays at least 360×240, no bigger than the browser window, with its top bar on screen, and keeps its size and place as before (#84).

## 0.17.0 (2026-12-11)

### Added

- **Drag to reorder tasks.** Each task in a list has a handle on its left (shown when the pointer is over the row, always on a phone): drag it, or focus it and use Space and the arrow keys. The list still sorts by priority, then due date, so a task only moves among the tasks with the same priority and due date. Dropped above a more urgent task or one due sooner, it stops just below it, and says why. The order is kept for every list, and a list showing only some tasks (one client's) doesn't move the others. A new task starts at the top of its place, as before. Not in _Done_ and _Cancelled_, which are latest first, and subtasks keep their parent's order. The API: `POST /api/tasks/order` (#64).

## 0.16.0 (2026-12-11)

### Added

- **The terminal in a window of its own.** A pop-out button in the terminal window's top bar opens the terminal outside the browser tab, in a separate window (the `/terminal` page) that can go anywhere, such as on another screen. While it's out, the terminal button in the app brings it to the front, and its green dot still counts the running terminals; the window's own button puts the terminal back into the app. The terminals keep running throughout, and the app finds the window again after a reload (#71).

## 0.15.1 (2026-12-11)

### Changed

- **Text you can edit in place looks like a field.** A task's title, a note's label, a client's or project's name, the names in Settings and checklist steps used to look like plain text. Now each has a thin, light, slightly rounded border, a light background when the pointer is over it, and an outline in the app's colour while you type (#82).

## 0.15.0 (2026-12-11)

### Changed

- **`npm run dev` and `npm start` run at the same time.** The dev API server has a port of its own, 4320 (`DEV_PORT` in `.env`), so it no longer competes with `npm start` for 4310. The dev app is still on 5310, which forwards to it. `PORT` now only sets the live server's port, and the two can't be the same.

## 0.14.1 (2026-12-11)

### Fixed

- **A done subtask of a task still open** is listed in the _Done_ view, with "Subtask of …", instead of nowhere: a subtask is shown under its parent, or on its own when the parent isn't in the view. The same goes for _Cancelled_ and `view=closed`, as it already did for an open subtask of a closed task in _Open_. The _Done_ view now has what the dashboard counts as done.

## 0.14.0 (2026-12-11)

A cancelled task, a deleted note or a deleted entry can be deleted permanently, cancelled tasks no longer count as done, and the page says when the server needs a restart.

### Added

- **Delete permanently.** Nothing was ever deleted; now what should never have been there, such as a test, can go for good. A **cancelled** task has _Delete permanently_ next to _Reopen_ (it asks first), and goes with its notes, checklist, history and subtasks, which must be cancelled too. A deleted note or entry has _Delete permanently_ next to _Undo_ in the bell. A deleted subtask leaves a line in its parent's history, a note or entry in its task's, and each is in the log with who did it. The API: `DELETE /api/tasks/{id}/permanently`, `DELETE /api/task-notes/{id}/permanently` and `DELETE /api/task-note-entries/{id}/permanently`; a notification gives the last two as `purgePath`, and `purgedAt` once it's done (#76).
- **Cancelled**, a view of its own on the Tasks page and on client and project pages (`view=cancelled`) (#69).
- **Restart the server**: a red badge in the top bar when the page and the server are different versions. After an update, `npm start` builds the page anew, but a server still running keeps its old code and quietly drops what it doesn't know, such as the notes of a new task (#77).

### Changed

- **Cancelled isn't done** (#69):
  - The _Done_ view (`view=done`) lists only done tasks. `view=closed` still lists both.
  - A task's subtask count (`2/3 subtasks`) leaves cancelled subtasks out: they aren't done, and aren't left to do either. `subtaskProgress` in the API has `cancelled` next to `done` and `total`, and `done` counts only done subtasks.
  - _Done this week_ on the dashboard opens the _Done_ view.
- **The New task panel's notes** look like _Add a note_ on a task: the same fields, the same size (#77).

### Fixed

- Restoring something that wasn't deleted could still log "Restored", and deleting something already deleted "Deleted" (with a notification in the bell), when the change before was in the same millisecond. Whether it changed is now read before the change, instead of comparing times. Restoring a group or tag by creating one with its name is logged as "Restored" the same way (#74).
- **Notes written in the New task panel weren't saved, and changes in the log didn't say who made them** (#77, #78): the server kept running 0.12.0 after 0.13.0 was built, so it didn't know either. Restarting it is the fix; the new badge says when it's needed.

## 0.13.0 (2026-12-11)

Each change in the log says who made it, agents name themselves and their task, tasks show their number, and a new task can start with notes.

### Added

- **Who made each change, in the log**, at every level: `INFO  Task     #24 "Fix the header": Status changed from To do to Waiting (by claude-agent (task #24))`. It's the same sender the request log shows: the app, a browser, an agent, or the program that sent it (#72).
- **Agents name themselves.** The agent guidelines ask an agent to send every request with the User-Agent `claude-agent (task #<id>)`, and the log shows that name in full, with the task, instead of only its first word (#72).
- **Notes in the New task panel**: a _Description_ note ready to fill in, and _Add a note_ for more, saved with the task. A note left empty isn't added. `POST /api/tasks` takes `notes` (`[{"label": "Description", "body": "Markdown"}]`), part of "Created" in the history, like the checklist it starts with (#60).
- **Task numbers**: each task in the lists starts with its number, `#73 – Fix the header`, and so do "Subtask of", the latest changes in Settings and alerts (the task panel already said "Task #73") (#73).

### Changed

- **The built-in agent guidelines** say an agent works only on tasks marked _An agent can do this_, and have a section on the API: where it is, its full description at `$WORKHUB_API_URL/openapi.json`, the calls needed most, and the User-Agent to send. The `work-hub-task` skill and [CLAUDE.md](CLAUDE.md) say the same (#72).

### Fixed

- A refused change to a task that doesn't exist (`PATCH /api/tasks/99`, `POST /api/tasks/99/notes`) wasn't recorded in the bell: the notification pointed to the missing task, which the database refused, and the log showed `Couldn't record a notification`. It's now recorded without a link to a task (#70).

## 0.12.0 (2026-12-11)

A server log that says what each entry is about, with the reasons for refused requests, and a real difference between info and debug.

### Added

- **A kind on each log entry**, after its level: `Server`, `Request`, `Terminal`, `Task`, `Client`, `Project`, `Group`, `Tag`, `Status` or `Settings`, e.g. `INFO  Task     #24 "Fix the header": Status changed from To do to Waiting`.
- **Changes to clients, projects, groups, tags, task statuses and the settings** are written to the log in words, like a task's: added, which fields changed from what to what, deleted, restored (or retired, for a status). Long texts, such as guidelines, are only said to have changed.
- **Refused requests show at every level**, as warnings, with the error's code, its message, each problem validation found, and who sent it: `WARN  Request  POST /api/task-notes/99/entries 404 not_found: Note 99 does not exist (2.1 ms, by curl/8.7.1)`. A failed request (500 or more) is an error, as before.
- **Who sent a request**: "the app", "a browser", or the program it names, such as `curl/8.7.1` from claude in the terminal.

### Changed

- **Info no longer lists every request.** The requests that went fine are debug entries now, so info has the changes, the refused and failed requests and the server's own messages, and debug adds each request with its time, size and sender, the health checks and `304` answers, and what each change sent. The switch in **Settings → Server log** says so.
- Terminal messages lose their `Terminal:` prefix, since the kind says it.

## 0.11.0 (2026-12-11)

Rules for agents working on a task, kept in the app.

### Added

- **Settings → Agent guidelines**: how claude works on a task, for every client, in Markdown you can edit there. Which instructions come first (the guidelines, then the client's, then the project's, each later one overriding the earlier ones where they disagree, such as whether there's CI/CD), what to read before starting, fetching and pulling (and rebasing) before changing code, branch names, delivery with and without CI/CD, testing on the development site, bugs found on the way, notes and statuses. Until changed, it's the app's built-in text, and **Use the built-in text** goes back to it. These rules were in one client's guidelines; now they're for every client.
- **The `work-hub-task` skill** for claude, in [.claude/skills/work-hub-task/SKILL.md](.claude/skills/work-hub-task/SKILL.md): before a task, it loads the agent guidelines from the API, then the task's client and project guidelines. [CLAUDE.md](CLAUDE.md) points to it.
- `agentGuidelines` and `agentGuidelinesDefault` in `GET /api/settings`; `PATCH /api/settings` takes `agentGuidelines`, and `null` (or an empty text) goes back to the built-in text.
- The repository shares `.claude/skills/` in git; the rest of `.claude/` (local settings) stays out.

## 0.10.0 (2026-12-11)

The terminal asks where to start a chat, and follows the window's size.

### Added

- **A start panel instead of a chat that opens by itself.** When the terminal opens with nothing running, and behind the **New chat** button, it asks:
  - **Folder**: where the chat starts. The app's folder, a folder used before, or any path (`~` and paths relative to the app's folder work). A folder that doesn't exist is refused with a message.
  - **Also give it access to**: other folders claude may read and change, passed as `--add-dir`.
  - Or **resume an earlier chat in this folder**, from the latest claude chats there.
- **Each terminal keeps its folder.** The window's top bar shows the folder of the terminal on screen, the list shows it under chats outside the app's folder, and resuming (from the list, or after a chat ended) happens in the chat's own folder, where claude keeps it.
- Folders a chat really started in are suggested next time (kept in this browser).
- `GET /api/terminal/chats?folder=` lists the chats of another folder; the WebSocket's `open` message takes `folder` and `addDirs`.

### Fixed

- Resizing the terminal window didn't resize the terminal in it, and the window's new size wasn't kept. The window is drawn through a portal that renders nothing at first, so the code that watches its size never started.

## 0.9.1 (2026-12-10)

### Fixed

- In the terminal's list of chats, a title with a long URL or file path pushed the close button (✕) out of sight. Titles now wrap, the ✕ stays next to every open chat, and hovering a chat shows its whole title.

## 0.9.0 (2026-12-10)

A terminal in the app that runs claude, as the first module you can switch off.

### Added

- **The terminal.** A button in the top bar, between the colour scheme switch and the bell, opens a floating terminal window: a real shell on this computer, in the app's folder, that starts `claude` right away. It uses your Claude login, not API tokens. The window can be moved, resized and hidden; the button's green dot shows terminals are running.
- **One terminal per claude chat.** The list beside the terminal shows the open chats and your earlier claude chats in the folder, newest first, titled by their name, claude's summary or your first message. Pick one to resume it (`claude --resume`), or start a **New chat**. Closing a running terminal asks first.
- **Terminals outlive server restarts.** They run in a small process of their own (the terminal host), so `npm run dev` restarting the server, for example because claude changed its code, doesn't end them; the window reconnects and shows what it missed. `Ctrl+C` on the app closes them.
- **claude knows the app.** Terminals get `WORKHUB_API_URL` and `WORKHUB_DATABASE`, and the new [CLAUDE.md](CLAUDE.md) lists the API calls to add tasks, change their status, write notes and tick checklist steps.
- **Pages reload when something else changes data.** When claude (or any script) changes something through the API, the open pages show it within a second. The app marks its own requests with an `X-Work-Hub-Client` header to tell them apart.
- **Settings → Modules**, with a switch for the terminal (on at first). Switched off, the button goes and open terminals close.
- `TERMINAL_FOLDER` and `TERMINAL_COMMAND` in `.env` change where the terminal starts and what it runs. `GET /api/terminal` and `GET /api/terminal/chats` report its state and the chats.

### Changed

- `CHANGES.md` is now `CHANGELOG.md`.

### Security

- The terminal only opens for this app's own page on this computer: from a loopback address (whatever `HOST` says), addressed to `localhost`, with the app's own `Origin`, so other web sites open in your browser can't reach it. The terminal host listens on a socket only you can open and answers only a server that knows its secret.

## 0.8.1 (2026-12-10)

A separate database for development.

### Added

- **`npm run dev` works on a dev database**, `data/workhub-dev.sqlite`, so trying things out never touches the real data. The first time, it's made as a copy of the live database (`data/workhub.sqlite`). The top bar shows **Dev data** while it's open, and `/api/health` says `database: dev`.
- **`npm run dev --db=prod`** first makes the dev database a fresh copy of the live data, then starts on it (`npm run dev -- --db=prod` works too). Development mode never opens the live database, and nothing is ever copied from dev to live; `npm start` always uses the live one.
- **`npm run db:copy-live`** makes the dev database a fresh copy of the live one, safely even while `npm start` runs. The old copy is kept as `data/workhub-dev.previous.sqlite`. It refuses to run while `npm run dev` has the dev database open.
- `DEV_DATABASE_PATH` in `.env` moves the dev database, like `DATABASE_PATH` moves the live one. The server refuses to start if both name the same file.

## 0.8.0 (2026-12-10)

Every change to a task is recorded and logged, and Settings shows the latest ones (follow-up to issue #4).

### Added

- **A full history for each task.** Besides status changes and corrected dates, a task's History now lists changes to its title, priority, due date, alert, client, project, parent, CRM link and agent flag (with the values before and after), tags added or removed, subtasks added, notes added, renamed, deleted or restored, note entries added, edited, deleted or restored, and checklist steps added, edited, ticked, unticked or removed. A long history shows its latest 10 changes, with a link for the rest.
- **Every change goes into the server log**, always, not only with debug entries on: `[2026-12-10 21:30:12] INFO  Task #24 "Fix the header": Status changed from To do to Waiting`. So the daily log files have them too.
- **Recent changes in Settings**: a table of the latest 50 changes to all tasks, newest first, with _Show older changes_ for more. Clicking a task opens it.
- **Days to keep log files** is a field in Settings (Server log card), 14 unless changed. Lowering it deletes the older files right away. The API has it as `logRetentionDays` on `/api/settings`.
- `GET /api/task-events` lists the latest changes, with each task's title (`limit`, `beforeId` for the next page, `taskId` for one task). Each history entry in the API now has `taskId` too.

### Changed

- `LOG_RETENTION_DAYS` in `.env` is gone: the number of days is the Settings field instead, stored in the database. `LOG_DIR` stays.
- A status change in a task's history reads "Status changed from To do to In progress" (it was "To do to In progress"), the same words as in the log.

## 0.7.1 (2026-12-10)

Every new task goes through the New task panel, subtasks too (issue #15).

### Changed

- **Add subtask** in a task's panel opens the full New task panel, titled "New subtask", so a subtask gets its status, priority, due date, alert, tags, CRM link, agent flag and checklist before it's saved. It starts with the parent's client and project. After _Add subtask_ the panel goes back to the parent, which lists the new subtask.
- **The one-line "Add a task…" fields are gone** from the Tasks page and from client and project pages. The _New task_ button (the round + on phones) is now the one way to add a task, so a task never starts with a title alone by accident. Type the title and press Enter in the panel for a quick one.

## 0.7.0 (2026-12-10)

Task statuses of your own (issue #18), and a flag for tasks an AI agent may do (issue #19).

### Added

- **Task statuses in Settings**: add statuses such as "In review" or "Invoiced", rename and recolour them, change their order, and delete the ones you don't need. Each status has a kind (To do, In progress, Waiting, Done or Cancelled), and the app goes by the kind: a task moved to "In review" (kind In progress) gets its start date, one moved to "Invoiced" (kind Done) is closed and counts as done on the dashboard.
- **A default status for each kind** (the star in Settings). The done circle uses the default Done status, _Reopen_ the default To do status, _Cancel task_ the default Cancelled status, and a new task starts in the default To do status.
- **Which statuses count as stuck** (the hourglass in Settings): In progress and Waiting, unless you change it. The Stuck view, the dashboard's stuck number and the "Stuck" mark on a row follow it.
- **Deleting a status that tasks have** asks where to move them first. Each moved task gets a history entry. A deleted status can be brought back with Undo, and history keeps its name.
- **"An agent can do this"**: a switch in the New task panel and in a task's panel. Rows show an _Agent_ mark. The API has `agentAllowed` on tasks, and `GET /api/tasks?agentAllowed=true&view=open` lists what an agent can pick up.
- The API: `GET`, `POST`, `PATCH` and `DELETE` on `/api/task-statuses`, and `POST /api/task-statuses/{id}/restore`. Every task carries `statusCategory` (its status's kind) besides `status`.

### Changed

- A task's `status` is now a status's key, checked against `task_statuses`, instead of one of five fixed words. The five built-in keys stay the same, so existing tasks and integrations keep working.
- Grouping the Tasks list by status orders the sections by kind (In progress, Waiting, To do, Done, Cancelled) and then by the order in Settings, in each status's colour.
- The database migration rebuilds the `tasks` table. It turns foreign key checks off while migrating and checks every reference before turning them back on, so no row can be lost or left pointing nowhere.

## 0.6.0 (2026-12-10)

The server log gets levels, a debug switch in Settings and daily log files (issue #4).

### Added

- **Levels on every log line**: `[2026-12-10 21:30:12] INFO  GET /api/tasks 200 (1.2 ms)`. Debug entries say `DEBUG`, and failed requests (status 500 or more) and other errors say `ERROR`. In a terminal the levels are in colour.
- **A debug switch in Settings** (Server log card). It shows debug entries right away, without restarting the server, and turns off again at the next restart unless `.env` has `LOG_LEVEL=debug`. The API has it as `logLevel` on `/api/settings`.
- **More in debug**: what each change sent (cut after 300 characters) and the size of each answer, besides the health checks and 304 answers.
- **Log files**: one per day in `data/logs` (`workhub-2026-12-10.log`), the same lines without colour. Files older than 14 days are deleted. `LOG_DIR` and `LOG_RETENTION_DAYS` in `.env` change the folder and the number of days; `LOG_DIR=` with nothing turns files off.

## 0.5.2 (2026-12-10)

A fix for open subtasks of a closed task (issue #16).

### Fixed

- **Closing a task with open subtasks asks what to do with them**: mark them done too (or cancel them too, when the task is cancelled), or leave them open. This applies to the done circle on a row, the status menu and the panel's Cancel task button. Each subtask closed this way gets its own history entry.
- **An open subtask of a closed task shows in the Open list** on its own, with "Subtask of …", instead of disappearing from it. Before, it only showed in Today, Next 7 days or Stuck, while the dashboard still counted it as open.
- The subtasks in a task's panel no longer say "Subtask of" that same task.

### Added

- `closeOpenSubtasks: true` on `PATCH /api/tasks/{id}` gives the task's open subtasks its new status (done or cancelled). It only works for a task that ends up done or cancelled (error `subtasks_need_closed_task`); sent alone on a task closed earlier, it closes the subtasks that were left open.

## 0.5.1 (2026-12-08)

Reading a task's notes through the API, so another program (such as an AI agent) can pick up a task and work on it.

### Added

- `GET /api/tasks/{id}/notes` lists a task's notes with their entries. Add `?includeDeleted=true` to see the deleted ones too.
- `GET /api/task-notes/{id}` returns one note with its entries.
- `GET /api/tasks/{id}` now gives each subtask its notes, so one call returns the task, its notes, and its subtasks with their notes. The client's passport is at `GET /api/clients/{clientId}` and the project's at `GET /api/projects/{projectId}`.

## 0.5.0 (2026-12-07)

The task list rework: the fifth and sixth batches from the first round of feedback. Batch 5 was the mock-ups; this is version 2 of them, "two-line rows, sections by priority".

### Added

- **Sections, with Group by.** The Tasks page splits the list by priority (the default), due date (Overdue, Today, Next 7 days, Later, No due date; done tasks with a past date go under Earlier), client, project or status, or not at all. Clients and projects follow the order of their groups. Click a section's header to fold it away. The browser remembers both the grouping and the folded sections.
- **Subtasks under their parent.** A task with subtasks has an arrow on the left that shows them under it, in the order the task panel has them, done ones crossed out.
- **New task button.** It opens the side panel with every field a new task can have: title, status (To do), client and project, priority, due date, alert, tags, CRM link and checklist. Nothing is saved until Add task; the panel then shows the new task, where notes and subtasks can be added. Back afterwards closes the panel. It's on the Tasks page and on client and project pages, where the new task belongs to that client or project. On the Tasks page it takes the client and project picked in the filters.
- **A floating + on phones** in place of the New task button, at the bottom right.
- **A project filter** on the Tasks page, next to the client one. With a client picked it lists only that client's projects.
- The API: `effectivePriority` and `parentTitle` on every task, `parentId` to list one task's subtasks, and `sort=position` for the panel's order.

### Changed

- **Each task takes two lines**: the title, then the client's group colour, client and project, due date, alert time, checklist and subtask progress, and tags. The rows of a section sit in one card instead of a card each, and the open task is highlighted.
- **A parent sorts with its most urgent open subtask**: a task with no priority and a High subtask sits with the High tasks, marked "Subtask: High". Once that subtask is done, it goes back to its own place. The priority filter still looks at a task's own priority.
- A subtask listed on its own (Today, Next 7 days and Stuck) says which task it belongs to.
- Due dates far ahead are plain text; overdue, today and tomorrow keep their coloured badges.

## 0.4.0 (2026-12-06)

Notifications: the fourth batch from the first round of feedback.

### Added

- **A bell at the far right of the top bar** lists your notifications, newest first, with the number of unread ones on it. It keeps:
  - **alerts**, with Open and, while the task's alert is still that time, In 10 min and In 1 hour;
  - **things you deleted**, with Undo, so a deleted note or group can still be brought back after its pop-up is gone. After an Undo, the list says when it was restored;
  - **changes that didn't work**, with what went wrong, and a link to the task when there is one.
- Closing the list marks what you saw as read. An alert is also read once you act on its pop-up or close it.
- The API: `GET /api/notifications`, `POST /api/notifications/{id}/pop-up`, `PATCH /api/notifications/{id}` and `POST /api/notifications/read-all` (see the Notifications section at `/api/docs`). Deletes and refused changes made through the API by other tools are listed too.

### Changed

- **Pop-ups appear at the top right, just below the top bar**, instead of the bottom right where they covered the task panel. They still show over the panel when it's open.
- **The API remembers which alerts popped up**, instead of each browser. An alert pops up once, in one tab, even when you change the address by hand, reload, or use another browser or address (localhost:5310 and localhost:4310 used to remember separately). An alert missed by more than 12 hours waits in the bell's list instead of popping up.
- The app asks for new alerts every 15 seconds (it looked at the clock every 20 seconds before).

### Fixed

- The Undo pop-up after deleting a note or an entry sometimes didn't appear: the note's row was gone before the delete finished, and the pop-up went with it.
- In the Undo pop-up, a long name could squeeze the Undo button until it was cut off.

### Updating

- The first start after updating lists the alerts that had already passed on open tasks as popped up and read, since the app showed them before, so they don't pop up again.

## 0.3.0 (2026-12-06)

The task panel's dates and notes: the third batch from the first round of feedback.

### Added

- **Correct a task's created, started and ended dates.** "Edit dates", next to the dates at the top of the task panel, shows a picker for each, for a task you add after you've already started or finished it. Each change is saved on its own and written to the task's history, like "Started date changed from 30 Nov 2026, 09:00 to 25 Nov 2026, 09:00". The dates must stay in order (created, then started, then ended) and can't be in the future; the end date can only be changed on a Done or Cancelled task, and an In progress task keeps a start date. "In this status since", and so the Stuck view, follow a corrected date. The API takes `createdAt`, `startedAt` and `endedAt` in `PATCH /api/tasks/{id}`, with the errors `date_in_future`, `dates_out_of_order`, `ended_at_not_allowed` and `started_at_required`.
- **Named notes, each with its own dated entries.** A task can have several notes, like "Findings" or "What the client said". "Add a note" asks for a label and the first entry. Each note has a box to add an entry, and its entries are listed newest first with the date and time they were written. An entry can be edited (it keeps its date and says "edited") or deleted, a note can be renamed by clicking its label or deleted, and a deleted note or entry can be brought back with Undo. Entries take Markdown, and Ctrl+Enter or ⌘+Enter saves.
- **Search finds notes.** The search on the Tasks page also looks in note labels and entries, not only in titles.

### Changed

- The API's notes live at `/api/tasks/{id}/notes`, `/api/task-notes/{id}` and `/api/task-note-entries/{id}` (see the Notes section at `/api/docs`). Tasks no longer have a `notes` field: the task details (`GET /api/tasks/{id}`) list the task's notes with their entries.

### Updating

- The first start after updating moves each task's notes into a note labelled "Notes", as its first entry, dated when the task was last changed. You can rename that note.

## 0.2.0 (2026-12-06)

Clients and colours: the second batch from the first round of feedback.

### Added

- **Each group has its own client**, for work for the group itself: Netivo gets "Netivo (internal)", so a task or a project (backups, website optimization...) can belong to Netivo itself. It's made with the group and named after it, comes first in its group on the Clients page, and follows the group when it's renamed, deleted or restored. Its name and group can't be changed on their own (the API answers `built_in_client`), but it can be deleted like any client. A group whose name already says internal gives its name as it is, so the starting Internal group's client is just "Internal".
- **Any colour for groups and tags.** Under the 13 ready-made colours there's now a colour picker and a hex field. In the charts, a hand-picked colour that's too pale for the card is darkened just enough to show (or lightened in dark mode). The API takes hex colours too, like `#3a7bd5`.
- **A warning when two groups look alike.** When two groups' colours are hard to tell apart in the dashboard's charts, the chart's legend says so, and so does Settings, in the Groups card and while you pick a colour.
- **New group on the Clients page**, with its name and colour. The colour starts on the one the app would pick: the first of the usual order that no group has yet.
- **"+ New group" in the New client form**, at the end of the group list, to create a group without leaving the form. The new group is then picked for the client.
- **A "Manage groups" link on the Clients page**, to Settings, where groups are renamed, reordered and deleted.

### Updating

- The first start after updating adds the built-in clients to your database. If a group already has a client named exactly like it (say a "Netivo" client in the Netivo group), that client becomes the group's built-in one and is renamed "Netivo (internal)", keeping its projects, tasks and passport, so nothing is doubled.

## 0.1.1 (2026-12-06)

Fixes from the first round of feedback, after a week of daily use.

### Fixed

- **Alerts came back while you typed the time.** The alert field saved every keystroke, so typing 14:45 briefly saved 14:00 and 14:04, and those times, already in the past, popped up as alerts. The date pickers now save once you're done: when the picker closes after a change, or when you press the check button or Enter. Escape closes the picker without saving.
- **Port 4310 showed an old version during development.** With `npm run dev`, the API server also served the last `npm start` build, so a tab left open on localhost:4310 ran old web app code against the new API. During development it now sends you to port 5310.
- **The dashboard left out subtasks in some numbers.** Subtasks now count everywhere, like they already did in the Today and Stuck views: open tasks, open tasks per client, done this week and tasks finished per week. The Open tile says how many of its tasks are subtasks.

### Changed

- **Empty date pickers open on a sensible date.** The due date opens with today selected, and the alert at the next full hour (at 14:23, that's 15:00 today). Nothing is saved until you pick a date or confirm, so opening a picker just to look leaves the field empty.
- **Alerts can't be set in the past.** In the alert picker, past days are shaded and can't be picked, and a time earlier today moves up to the next minute. The API refuses a past alert time too (error `alert_in_past`), so other tools follow the same rule. An alert that has already passed stays as it is until you change it.
- **Past days are greyed in the due date picker.** They can still be picked, for a task that's already overdue.
- **The server log is quieter and shows the time.** Each line starts with the date and time, like `[2026-12-06 14:05:09] GET /api/tasks 200 (3.1 ms)`. Health checks (the app asks every 30 seconds whether the server still runs) and `304 Not Modified` answers are left out. To see them, set `LOG_LEVEL=debug` in `.env`.
- **Fewer repeated requests.** The lists of clients, projects, groups and tags are kept for a minute instead of being loaded again each time you open a task. Changing one of them in the app still shows up at once.
- Continuous integration also runs on pushes to `develop`.

## 0.1.0 (2026-11-29)

The first version, built in three steps.

### Step 1: plan and skeleton

- The spec in [docs/spec.md](docs/spec.md): what the app is for, the data, the screens and the API.
- Three npm workspaces: `shared/` (types and validation with Zod), `server/` (an Express API with a SQLite database through Drizzle ORM) and `web/` (React, Vite and Mantine).
- The API is described with OpenAPI, generated from the same schemas that validate requests, and can be tried out at `/api/docs`.
- Tests, type checks, formatting and a build run on Linux and Windows on every pull request.

### Step 2: clients, projects and tasks

- Client groups (Netivo, My clients, Internal to start with), clients and projects, each client and project with a passport: domain, guidelines and your own fields.
- Tasks with a status (To do, In progress, Waiting, Done, Cancelled), priority, due date, notes in Markdown, a checklist, subtasks (one level deep), tags and a link to the CRM.
- Created, started and ended times are recorded on their own, and each status change goes into the task's history.
- The Tasks page with a quick-add bar, the views Open, Today, Next 7 days, Stuck, Done and All, filters, and a side panel to edit a task.
- Nothing is ever deleted: tasks are cancelled, and groups, clients, projects and tags are marked as deleted and can be restored.

### Step 3: alerts and the dashboard

- Alerts: at a task's alert time, a message shows in the app with Open, In 10 min and In 1 hour, and the computer shows a notification if you turned them on in Settings. The tab title counts the tasks that need you today.
- A task counts as stuck after 14 days in progress or waiting; the number of days can be changed in Settings.
- The dashboard: open tasks, due today, stuck and done this week; open tasks per client; the tasks stuck the longest; tasks finished per week by group; and how long tasks took from start to done.
