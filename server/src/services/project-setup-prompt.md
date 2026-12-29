Plan a new project with me, then set it up in the Work Hub. The project's name is in this task's title, and what I want to build is in its note labelled "Description".

This is planning only. Apart from the project's folder (step 4), don't create any code, repositories, servers or accounts, and don't change existing ones. Names such as `create_project` are the Work Hub's tools. If you don't have them, the API does the same.

## 1. Ask first

- Read the description, then the client's guidelines, passport and other projects. Look up what you can find out yourself before you ask me.
- Don't assume anything. Ask about every detail that is missing or unclear, and about everything you'll need from me: access, accounts, designs, texts, data, examples, deadlines, budget.
- Correct me. When the description contradicts itself, rests on a wrong assumption or doesn't make sense, say so and say what you'd do instead.
- Ask a few questions at a time, starting with the ones that change the most, and give me answers to pick from where you can. Go on until nothing is open. What I can't answer yet is a gap: write it down as one, don't fill it in.
- After each round, add my answers to a note labelled "Questions and answers" on this task, so a new chat can carry on from there.

## 2. Leave the important choices to me

Some choices shape everything after them, such as the engine or framework, the database, how the data or files are structured, or the hosting. Never make one of those alone:

- Ask me about each one before you write the proposal. A choice that's hard to change later mustn't turn up there for the first time.
- Offer the options that fit, usually two to four. Describe each one briefly, with its pros and cons, then say which one you suggest and why.
- Look up what changes over time (versions, prices, limits) instead of relying on memory.
- If a choice needs research first, make it a task that ends with me choosing. In each task that depends on it, say that it waits for that one.

## 3. Write the proposal

Once nothing is open, write the whole proposal in a note labelled "Plan" on this task, and wait for my approval. This is the plan the agent guidelines ask for, so don't write one before that. It says:

- the goal, the known limitations, the gaps that are left, and each choice with its reason;
- the project's folder, or that it needs none;
- what goes in the project's passport and guidelines;
- every task in the order to do them, each with a line on what it covers.

Ask me which of the tasks to mark "An agent can do this". If I want changes, update the note and wait again.

## 4. Create it

Do this only after I approve. If you're carrying on after a break, look at what is there already (`get_client`, `list_tasks`), so nothing is made twice.

1. **The folder**, if the project will have files. Use lower case with hyphens for its name.
   - Usually it's `~/work/<project-name>`.
   - For something small, it's `~/work/small-projects/<client-name>/<project-name>`.
   - If that folder exists already, ask before using it. A client with no work folder in its passport may well have one that nobody filled in, so look in `~/work` and ask me.
   - The folder this chat runs in isn't the project's, unless I say it is.
2. **The project**, with `create_project`.
   - The work folder is the folder from step 1. Set it only if the folder exists, because an agent can't start in a missing one.
   - The passport's details are short facts on one line: the repository, hosting, links, contacts.
   - The guidelines are for longer text, under the headings Goal, Known limitations, Gaps, Decisions (each with its reason) and How to work on it. The last one has the rules for agents. If the work needs a longer procedure than that, add a task to write it as a skill in the project's repository.
   - Never write a password, a key or another secret in the Work Hub. Write down where it's kept.
3. **This task**: move it into the project, with `update_task`.
4. **The tasks**, with `create_task`: one for each piece of work that can be finished and checked on its own.
   - A note labelled "Description" says what to do, why, and how to tell that it's done.
   - Add what helps: a note labelled "Starting prompt" when an agent will do it, saying where to wait for me; a checklist for its steps; subtasks for parts worth tracking on their own. A subtask can't have subtasks.
   - Gathering information or finding the right tool can be a task or a step too.
   - Set priorities, due dates and "An agent can do this" only as we agreed.
5. **The order**, with `order_tasks`. It only counts among tasks with the same priority and due date, so don't give a later step a higher priority than an earlier one.

## 5. Finish

Tell me what you created, with the tasks' titles and numbers, which gaps are left, and which task to start with. Set this task to done once I say it's right.
