import { expect, test, type Page } from "@playwright/test";

/**
 * Smoke tests: every page opens, and the main things work in a real browser: adding a task,
 * its timer, My day, the review, the task panel beside the list, its quick links, tag links and the morning
 * summary. They run on an empty in-memory database (see playwright.config.ts), so each test
 * makes the data it needs.
 */

/** Fails the test when the page throws or logs an error, even if what it checks still shows. */
function watchForErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  return errors;
}

/** Makes a task through the API, for tests that start from one. */
async function addTask(page: Page, title: string): Promise<number> {
  const response = await page.request.post("/api/tasks", { data: { title } });
  expect(response.ok()).toBe(true);
  return ((await response.json()) as { id: number }).id;
}

test("every page opens", async ({ page }) => {
  const errors = watchForErrors(page);
  const client = await page.request.post("/api/clients", { data: { name: "Smoke client" } });
  const clientId = ((await client.json()) as { id: number }).id;
  const project = await page.request.post("/api/projects", {
    data: { clientId, name: "Smoke project" },
  });
  const projectId = ((await project.json()) as { id: number }).id;

  // Each page and a text its content shows once it has loaded (in the page, not the menu).
  const pages: [string, string][] = [
    ["/tasks", "Tasks"],
    ["/my-day", "My day"],
    ["/clients", "Clients"],
    [`/clients/${clientId}`, "Smoke client"],
    [`/projects/${projectId}`, "Smoke project"],
    ["/dashboard", "Dashboard"],
    ["/review", "Review"],
    ["/settings", "Settings"],
    ["/settings/changes", "Change log"],
  ];
  for (const [path, title] of pages) {
    await page.goto(path);
    await expect(
      page.getByRole("main").getByText(title, { exact: true }).first(),
      path,
    ).toBeVisible();
  }
  await page.goto("/no-such-page");
  await expect(page.getByText("Page not found")).toBeVisible();

  // The tests' database is in memory, so Settings says backups are off instead of offering one.
  await page.goto("/settings?tab=app");
  await expect(page.getByText(/Backups are off/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Back up now" })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("a new task is added from the New task panel", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/tasks");
  await page.getByRole("button", { name: "New task" }).first().click();
  await page.getByLabel("Title").fill("Smoke: write the report");
  await page.getByRole("button", { name: "Add task" }).click();

  // The panel now shows the new task, and the list behind it has it.
  await expect(page.getByRole("dialog").getByText("Start timer")).toBeVisible();
  await expect(page.getByRole("button", { name: /– Smoke: write the report/ })).toBeVisible();
  expect(errors).toEqual([]);
});

test("a task's timer starts and stops with a note", async ({ page }) => {
  const errors = watchForErrors(page);
  const id = await addTask(page, "Smoke: timer");
  await page.goto(`/tasks?task=${id}`);

  // The panel (a drawer on this window); the list behind it has a timer button too.
  const panel = page.getByRole("dialog");
  await expect(panel.getByText("No time tracked yet")).toBeVisible();
  await panel.getByRole("button", { name: "Start timer" }).click();
  await panel.getByRole("button", { name: `Stop the timer of #${id}` }).click();
  await page.getByLabel("What did you do?").fill("Checked the smoke test");
  await page.getByRole("button", { name: "Stop", exact: true }).click();

  // The time section now has the entry, with its note.
  await expect(panel.getByText("Checked the smoke test")).toBeVisible();
  expect(errors).toEqual([]);
});

test.describe("on a wide window", () => {
  test.use({ viewport: { width: 1600, height: 900 } });

  test("the task panel sits beside the list and switches tasks", async ({ page }) => {
    const errors = watchForErrors(page);
    const first = await addTask(page, "Smoke: first task");
    const second = await addTask(page, "Smoke: second task");
    await page.goto("/tasks");

    await page.getByRole("button", { name: `#${first} – Smoke: first task` }).click();
    const panel = page.getByRole("complementary", { name: "Task panel" });
    await expect(panel.getByText("Task #" + first)).toBeVisible();

    // The list stays usable: clicking another task shows it in the panel.
    await page.getByRole("button", { name: `#${second} – Smoke: second task` }).click();
    await expect(panel.getByText("Task #" + second)).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`task=${second}`));

    await page.getByRole("button", { name: "Close the task panel" }).click();
    await expect(page).not.toHaveURL(/task=/);
    expect(errors).toEqual([]);
  });
});

test("a task's panel links to its client's pages, and a tag filters the list", async ({ page }) => {
  const errors = watchForErrors(page);
  const client = await page.request.post("/api/clients", {
    data: {
      name: "Links client",
      domain: "links-client.example",
      passportFields: [
        { label: "Admin panel", value: "https://links-client.example/admin" },
        { label: "Hosting", value: "OVH" },
      ],
    },
  });
  const clientId = ((await client.json()) as { id: number }).id;
  const task = await page.request.post("/api/tasks", {
    data: { title: "Smoke: links", clientId, tags: ["smoke-tag"] },
  });
  const created = (await task.json()) as { id: number; tags: { id: number }[] };
  const id = created.id;
  const tagId = created.tags[0]!.id;

  await page.goto(`/tasks?task=${id}`);
  const panel = page.getByRole("dialog");
  await expect(panel.getByRole("link", { name: "links-client.example" })).toHaveAttribute(
    "href",
    "https://links-client.example",
  );
  await expect(panel.getByRole("link", { name: "Admin panel" })).toHaveAttribute(
    "href",
    "https://links-client.example/admin",
  );
  // A passport line that isn't a web address stays out.
  await expect(panel.getByRole("link", { name: "Hosting" })).toHaveCount(0);

  // The tag on the task's row opens the list filtered by that tag.
  await page.goto("/tasks");
  await page.getByRole("link", { name: "smoke-tag" }).first().click();
  await expect(page).toHaveURL(new RegExp(`tagId=${tagId}`));
  await expect(page.getByRole("button", { name: `#${id} – Smoke: links` })).toBeVisible();
  expect(errors).toEqual([]);
});

test("tasks are planned on My day, in an order of their own", async ({ page }) => {
  const errors = watchForErrors(page);
  const first = await addTask(page, "Smoke: plan first");
  const second = await addTask(page, "Smoke: plan second");

  // The sun on a task's row puts it on My day; the page lists it, the other task isn't there.
  await page.goto("/tasks");
  await page.getByRole("button", { name: `Put on My day: #${first}` }).click();
  await expect(page.getByRole("button", { name: `Take off My day: #${first}` })).toBeVisible();
  await page.goto("/my-day");
  const rows = page.getByRole("button", { name: /– Smoke: plan / });
  await expect(rows).toHaveText([/Smoke: plan first/]);

  // "Add tasks" searches the open tasks and adds them at the bottom.
  await page.getByRole("button", { name: "Add tasks" }).click();
  const modal = page.getByRole("dialog", { name: "Add tasks to My day" });
  await modal.getByPlaceholder("Search open tasks").fill("Smoke: plan");
  await expect(modal.getByRole("button", { name: `Add #${first} to My day` })).toHaveCount(0);
  await modal.getByRole("button", { name: `Add #${second} to My day` }).click();
  await expect(modal.getByRole("button", { name: `Add #${second} to My day` })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(rows).toHaveText([/Smoke: plan first/, /Smoke: plan second/]);

  // Moved with the keyboard (focus the row, Space, an arrow, Space), the order changes and stays.
  await page.getByRole("button", { name: `#${second} Smoke: plan second` }).focus();
  // dnd-kit starts listening for the arrow keys a moment after Space.
  await page.keyboard.press("Space");
  await page.waitForTimeout(150);
  await page.keyboard.press("ArrowUp");
  await page.waitForTimeout(150);
  await page.keyboard.press("Space");
  await expect(rows).toHaveText([/Smoke: plan second/, /Smoke: plan first/]);
  await page.reload();
  await expect(rows).toHaveText([/Smoke: plan second/, /Smoke: plan first/]);

  // The Tasks page keeps its own order: both tasks have no priority or date, so newest first.
  await page.goto("/tasks");
  const listed = page.getByRole("button", { name: /– Smoke: plan / });
  await expect(listed).toHaveText([/Smoke: plan second/, /Smoke: plan first/]);
  expect(errors).toEqual([]);
});

test("a task made on My day starts there, and a finished one stays for the day", async ({
  page,
}) => {
  const errors = watchForErrors(page);
  await page.goto("/my-day");
  await page.getByRole("button", { name: "New task" }).first().click();
  await page.getByLabel("Title").fill("Smoke: made on My day");
  // The box is ticked because the panel was opened from My day.
  await expect(page.getByLabel("Also put it on My day")).toBeChecked();
  await page.getByRole("button", { name: "Add task", exact: true }).click();

  const panel = page.getByRole("dialog");
  await expect(panel.getByRole("button", { name: "On My day" })).toBeVisible();
  const id = new URL(page.url()).searchParams.get("task");
  expect(id).not.toBeNull();
  await page.keyboard.press("Escape");
  const row = page.getByRole("button", { name: /– Smoke: made on My day/ });
  await expect(row).toBeVisible();

  // Done today: it moves under "Finished today" and stays on the page.
  await page.request.patch(`/api/tasks/${id}`, { data: { status: "done" } });
  await page.reload();
  await expect(page.getByText("Finished today")).toBeVisible();
  await expect(row).toBeVisible();
  expect(errors).toEqual([]);
});

test("a task is sent to an agent with a starting prompt", async ({ page }) => {
  const errors = watchForErrors(page);
  const id = await addTask(page, "Smoke: send to agent");

  // No real terminal: the page is told one can run, and the socket's messages are collected.
  await page.route("**/api/terminal", (route) =>
    route.fulfill({
      json: {
        enabled: true,
        available: true,
        unavailableReason: null,
        running: 0,
        folder: "/tmp/workhub",
        command: "claude",
        chats: true,
      },
    }),
  );
  const sent: Record<string, unknown>[] = [];
  await page.routeWebSocket("**/api/terminal", (socket) => {
    socket.onMessage((message) =>
      sent.push(JSON.parse(String(message)) as Record<string, unknown>),
    );
    socket.send(JSON.stringify({ type: "sessions", sessions: [] }));
  });

  await page.goto(`/tasks?task=${id}`);
  const panel = page.getByRole("dialog");
  await panel.getByRole("button", { name: "Send to agent" }).click();

  // The pop-up: the task isn't marked for an agent yet. With no prompt the agent plans first
  // anyway, so "Plan first" is ticked and can't be changed until there is a prompt.
  const popup = page.getByRole("dialog", { name: `Send task #${id} to an agent` });
  await expect(popup.getByText("isn't marked")).toBeVisible();
  await expect(popup.getByLabel("Plan first")).toBeChecked();
  await expect(popup.getByLabel("Plan first")).toBeDisabled();
  await popup
    .getByLabel("Starting prompt")
    .fill("Fix the header on mobile, test it, and wait for my approval.");
  await expect(popup.getByLabel("Plan first")).not.toBeChecked();
  await expect(popup.getByLabel("Plan first")).toBeEnabled();
  // Where the agent starts, which other folders it reaches, and the model it runs on.
  await popup.getByLabel("Also give it access to").fill("~/work/other");
  await popup.getByLabel("Also give it access to").press("Enter");
  await popup.getByLabel("Model").click();
  await page.getByRole("option", { name: "Haiku" }).click();
  await popup.getByRole("button", { name: "Mark it and send" }).click();

  // The terminal was asked to open a chat for the task, and the task has what it needs.
  await expect
    .poll(() => sent.find((message) => message.type === "open"))
    .toMatchObject({ type: "open", taskId: id, addDirs: ["~/work/other"], model: "haiku" });
  // Without "Plan first" ticked, the prompt note decides, so no plan is asked for.
  expect(sent.find((message) => message.type === "open")).not.toHaveProperty("plan");
  const task = (await (await page.request.get(`/api/tasks/${id}`)).json()) as {
    agentAllowed: boolean;
    notes: { label: string; entries: { body: string }[] }[];
  };
  expect(task.agentAllowed).toBe(true);
  expect(task.notes.find((note) => note.label === "Starting prompt")?.entries[0]?.body).toBe(
    "Fix the header on mobile, test it, and wait for my approval.",
  );

  // A note called "Initial prompt" is the prompt as well: the pop-up shows it and adds to it.
  const second = await page.request.post("/api/tasks", {
    data: {
      title: "Smoke: initial prompt",
      agentAllowed: true,
      notes: [{ label: "Initial prompt", body: "Make a plan, then wait for me." }],
    },
  });
  const secondId = ((await second.json()) as { id: number }).id;
  await page.goto(`/tasks?task=${secondId}`);
  await page.getByRole("dialog").getByRole("button", { name: "Send to agent" }).click();
  const again = page.getByRole("dialog", { name: `Send task #${secondId} to an agent` });
  await expect(again.getByLabel("Initial prompt")).toHaveValue("Make a plan, then wait for me.");
  await again.getByLabel("Initial prompt").fill("Build the fix, then wait for me.");
  // A plan this time, whatever the prompt says to do.
  await again.getByLabel("Plan first").check();
  await again.getByRole("button", { name: "Send to agent" }).click();
  await expect
    .poll(() => sent.filter((message) => message.type === "open").length)
    .toBeGreaterThan(1);
  expect(sent.filter((message) => message.type === "open")[1]).toMatchObject({
    taskId: secondId,
    plan: true,
  });
  const other = (await (await page.request.get(`/api/tasks/${secondId}`)).json()) as {
    notes: { label: string; entries: { body: string }[] }[];
  };
  expect(other.notes.map((note) => note.label)).toEqual(["Initial prompt"]);
  expect(other.notes[0]?.entries.map((entry) => entry.body)).toEqual([
    "Build the fix, then wait for me.",
    "Make a plan, then wait for me.",
  ]);
  expect(errors).toEqual([]);
});

// Last, as its overdue task would make the summary come up in the tests after it.
test("the review lists yesterday's time by task and by client, and summarizes it in a pop-up", async ({
  page,
}) => {
  const errors = watchForErrors(page);
  // Yesterday in the browser's time zone (playwright.config.ts sets Europe/Warsaw).
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw" }).format(new Date());
  const yesterday = new Date(Date.parse(today) - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const client = await page.request.post("/api/clients", { data: { name: "Review client" } });
  const clientId = ((await client.json()) as { id: number }).id;
  const task = await page.request.post("/api/tasks", {
    data: { title: "Fix the header", clientId },
  });
  const taskId = ((await task.json()) as { id: number }).id;
  const entry = await page.request.post(`/api/tasks/${taskId}/time-entries`, {
    data: {
      startedAt: `${yesterday}T09:00:00.000Z`,
      endedAt: `${yesterday}T09:45:00.000Z`,
      note: "Found the broken menu",
    },
  });
  expect(entry.ok()).toBe(true);

  // It starts on yesterday: the task with its entry and note, and the time in the numbers.
  await page.goto("/review");
  const card = page.getByTestId("review-task");
  await expect(card.getByText("Fix the header")).toBeVisible();
  await expect(card.getByText("Found the broken menu")).toBeVisible();
  await expect(page.getByRole("main").getByText("45m").first()).toBeVisible();

  // By client puts the same card under its client, and the choice stays after a reload.
  await expect(page.getByTestId("review-client")).toHaveCount(0);
  await page.getByText("By client", { exact: true }).click();
  await expect(page.getByTestId("review-client")).toHaveText("Review client");
  await page.reload();
  await expect(page.getByTestId("review-client")).toHaveText("Review client");
  await page.getByText("By task", { exact: true }).click();
  await expect(page.getByTestId("review-client")).toHaveCount(0);

  // Another range goes in the address, and a range with nothing in it can't be summarized.
  await page.getByRole("button", { name: "Today", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`from=${today}&to=${today}`));
  await page.goto("/review?from=2020-01-01&to=2020-01-03");
  await expect(page.getByTestId("review-days").getByText("nothing tracked")).toHaveCount(3);
  await expect(page.getByText("Nothing was tracked, written or finished")).toBeVisible();
  await expect(page.getByRole("button", { name: "Summarize with agent" })).toBeDisabled();
  await page.goto(`/review?from=${yesterday}&to=${yesterday}`);
  await expect(card.getByText("Fix the header")).toBeVisible();

  // The summary comes in a pop-up and the list stays. (The agent itself is covered by the server's
  // tests: here the answer is made up, so no claude has to run.)
  await page.route("**/api/review/summary", (route) =>
    route.fulfill({
      status: 200,
      json: {
        from: yesterday,
        to: yesterday,
        model: "haiku",
        summary: "## Review client (45m)\n- Fixed the menu",
        entries: 1,
        notes: 0,
        createdAt: new Date().toISOString(),
      },
    }),
  );
  await page.getByRole("button", { name: "Summarize with agent" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByTestId("summary-text").getByText("Fixed the menu")).toBeVisible();
  await expect(dialog.getByText(/Written by haiku/)).toBeVisible();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(card.getByText("Found the broken menu")).toBeVisible();
  // Nothing has failed so far. (A refused request makes the browser log an error of its own, so
  // the check comes before the one below.)
  expect(errors).toEqual([]);

  // When the agent fails, the pop-up says why and offers to try again.
  await page.unroute("**/api/review/summary");
  await page.route("**/api/review/summary", (route) =>
    route.fulfill({
      status: 503,
      json: { error: { code: "agent_not_found", message: 'The command "claude" was not found.' } },
    }),
  );
  await page.getByRole("button", { name: "Summarize with agent" }).click();
  await dialog.getByRole("button", { name: "Write it again" }).click();
  await expect(dialog.getByText('The command "claude" was not found.')).toBeVisible();
});

test("the review summary's request is changed in Settings, and goes back to the built-in text", async ({
  page,
}) => {
  const errors = watchForErrors(page);
  await page.goto("/settings?tab=app");
  const card = page.getByTestId("review-summary-card");
  await expect(card.getByText("Built-in", { exact: true })).toBeVisible();
  await expect(card.getByText("Always name a task by its title")).toBeVisible();

  await card.getByRole("button", { name: "Edit" }).click();
  await card.getByRole("textbox", { name: "Review summary request" }).fill("Write three lines.");
  await card.getByRole("button", { name: "Save" }).click();
  await expect(card.getByText("Write three lines.")).toBeVisible();
  await expect(card.getByText("Built-in", { exact: true })).toHaveCount(0);

  // It is kept on the server, not only in this page.
  await page.reload();
  await expect(card.getByText("Write three lines.")).toBeVisible();

  await card.getByRole("button", { name: "Edit" }).click();
  await card.getByRole("button", { name: "Use the built-in text" }).click();
  await page.getByRole("button", { name: "Replace" }).click();
  await expect(card.getByText("Built-in", { exact: true })).toBeVisible();
  await expect(card.getByText("Always name a task by its title")).toBeVisible();
  expect(errors).toEqual([]);
});

test("Settings says how to connect claude, while the MCP server is on", async ({
  page,
  baseURL,
}) => {
  const errors = watchForErrors(page);
  await page.goto("/settings?tab=app");
  const card = page.getByTestId("mcp-card");
  const command = `claude mcp add --transport http --scope user work-hub ${baseURL}/mcp`;
  await expect(card.getByText(command)).toBeVisible();

  const module = page.getByLabel("MCP server for claude");
  try {
    // click, not check(): the switch moves a moment after the click, once the change is on its way.
    await module.click();
    await expect(module).not.toBeChecked();
    await expect(card.getByText("It's switched off")).toBeVisible();
    await expect(card.getByText(command)).toHaveCount(0);

    await module.click();
    await expect(module).toBeChecked();
    await expect(card.getByText(command)).toBeVisible();
  } finally {
    // The later tests get it on, also when this one fails half way.
    await page.request.patch("/api/settings", { data: { mcpEnabled: true } });
  }
  expect(errors).toEqual([]);
});

test("the morning summary shows once a day", async ({ page }) => {
  const errors = watchForErrors(page);
  const response = await page.request.post("/api/tasks", {
    data: { title: "Smoke: overdue", dueDate: "2020-01-01" },
  });
  const id = ((await response.json()) as { id: number }).id;

  await page.goto("/tasks");
  const summary = page.locator(".mantine-Notification-root", { hasText: "Your day" });
  await expect(summary.getByRole("button", { name: /overdue/ })).toBeVisible();
  await summary.getByRole("button", { name: /overdue/ }).click();
  await expect(page).toHaveURL(/view=today/);
  await expect(summary).toHaveCount(0);

  // Once a day: a reload doesn't show it again.
  await page.reload();
  await expect(page.getByRole("button", { name: `#${id} – Smoke: overdue` })).toBeVisible();
  await expect(summary).toHaveCount(0);
  await page.request.patch(`/api/tasks/${id}`, { data: { status: "cancelled" } });
  expect(errors).toEqual([]);
});

test("the side menu collapses to its icons, and stays as it was left", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/tasks");
  const menu = page.getByRole("navigation");
  const width = async () => (await menu.boundingBox())!.width;
  await expect.poll(width).toBeGreaterThan(150);

  await page.getByRole("button", { name: "Collapse the side menu" }).click();
  await expect.poll(width).toBeLessThan(80);
  await page.reload();
  await expect.poll(width).toBeLessThan(80);
  // The icons still lead to their pages.
  await menu.getByRole("link", { name: "Clients" }).click();
  await expect(page).toHaveURL(/\/clients$/);

  await page.getByRole("button", { name: "Expand the side menu" }).click();
  await expect.poll(width).toBeGreaterThan(150);
  expect(errors).toEqual([]);
});

test("a note's unfolded entries stay unfolded after looking at another task", async ({ page }) => {
  const errors = watchForErrors(page);
  const first = await addTask(page, "Smoke: task with notes");
  const second = await addTask(page, "Smoke: another task");
  const long = Array.from({ length: 12 }, (_, line) => `Line ${line + 1}`).join("\n\n");
  const note = await page.request.post(`/api/tasks/${first}/notes`, {
    data: { label: "Findings", body: long },
  });
  const { id } = (await note.json()) as { id: number };
  await page.request.post(`/api/task-notes/${id}/entries`, { data: { body: "The later entry" } });

  await page.goto(`/tasks?task=${first}`);
  await page.getByRole("button", { name: "Expand all in Findings" }).click();
  await expect(page.getByRole("button", { name: "Collapse all in Findings" })).toBeVisible();

  await page.goto(`/tasks?task=${second}`);
  await page.goto(`/tasks?task=${first}`);
  await expect(page.getByRole("button", { name: "Collapse all in Findings" })).toBeVisible();
  // Newest first: the entry added last, then the long one.
  await expect(page.getByText("Line 1", { exact: true })).toBeVisible();
  const older = await page.getByText("Line 1", { exact: true }).boundingBox();
  const newer = await page.getByText("The later entry").boundingBox();
  expect(newer!.y).toBeLessThan(older!.y);
  expect(errors).toEqual([]);
});
