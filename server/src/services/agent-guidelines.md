# Working on a Work Hub task

The general rules for an agent doing a task from the Work Hub, for every client.

## What comes first

Read the instructions in this order: these guidelines, then the task's **client's** guidelines and passport, then its **project's**. Each one is more specific than the one before, and where they disagree, the later one wins: a client's guidelines may override any rule here, and a project's may override its client's. They often say how that client's delivery works, for example "There's no CI/CD" for one client and "There's CI/CD" for another.

Above all of them come the user's CLAUDE.md files (for example: no changes on a server, and no commit or push, without the user's explicit go-ahead), and above those, what the user says in the chat.

## Before you start

1. Read the task: `GET /tasks/{id}` (its notes, checklist, subtasks and history).
2. Read its client, `GET /clients/{clientId}`, and its project, `GET /projects/{projectId}`, if it has one: their `guidelines` and `passportFields` (domains, the path to the local repository, connectors).
3. Set the task's status to in progress (`PATCH /tasks/{id}` `{"status": "in_progress"}`) and write your plan as a note (`POST /tasks/{id}/notes` `{"label": "Plan", ...}`). For several steps, add them to the checklist and tick them as you go.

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

- **Another bug found on the way**: don't fix it in passing. Create a task for it, with a note describing the problem. If the current task is a parent collecting fixes for a site (such as a "Poprawki" task, with each fix as a subtask), add it there as another subtask (`POST /tasks` with `parentId`, then the note on the new task).
- **After a fix**: add a note to the task with the problem you found and the fix you made.

## Statuses

- After the fix is made and deployed to the development site: **In progress**.
- **Done** only when the change is on production, verified and tested, and someone approved it (the user in the chat, or an approval or comment on the pull request).

Keep the task in step as you go: the user follows it in the app, which shows changes within a second.
