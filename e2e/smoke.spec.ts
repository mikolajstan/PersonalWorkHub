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
  await expect(panel.getByRole("button", { name: "Take off My day", exact: true })).toBeVisible();
  await panel.getByRole("button", { name: "Actions" }).click();
  await expect(page.getByRole("menuitem", { name: "Take off My day" })).toBeVisible();
  await page.keyboard.press("Escape");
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

  // A note called "Initial prompt" is the prompt as well: the window shows it and changes it.
  const second = await page.request.post("/api/tasks", {
    data: {
      title: "Smoke: initial prompt",
      agentAllowed: true,
      notes: [{ label: "Initial prompt", body: "Make a plan, then wait for me." }],
    },
  });
  const secondId = ((await second.json()) as { id: number }).id;
  const noteId = ((await second.json()) as { notes: { id: number }[] }).notes[0]!.id;
  await page.request.post(`/api/task-notes/${noteId}/entries`, { data: { body: "A correction" } });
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
  // Its first entry is the prompt, and is edited; the later one stays as it was.
  expect(other.notes[0]?.entries.map((entry) => entry.body)).toEqual([
    "A correction",
    "Build the fix, then wait for me.",
  ]);

  // The window floats: dragged by its title, and what's typed stays when the task's panel closes.
  await page.goto("/tasks");
  await page.getByRole("button", { name: `#${id} – Smoke: send to agent` }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Send to agent" }).click();
  await popup.getByLabel("Starting prompt").fill("Half a thought");
  const before = (await popup.boundingBox())!;
  await page.mouse.move(before.x + 100, before.y + 20);
  await page.mouse.down();
  await page.mouse.move(before.x - 200, before.y + 60, { steps: 5 });
  await page.mouse.up();
  const after = (await popup.boundingBox())!;
  expect(Math.round(after.x)).toBe(Math.round(before.x - 300));
  // Resized from its corner.
  await page.mouse.move(after.x + after.width - 6, after.y + after.height - 6);
  await page.mouse.down();
  await page.mouse.move(after.x + after.width - 106, after.y + after.height - 86, { steps: 5 });
  await page.mouse.up();
  const resized = (await popup.boundingBox())!;
  expect(Math.round(after.width - resized.width)).toBe(100);
  expect(Math.round(after.height - resized.height)).toBe(80);
  await page.goBack();
  await expect(popup.getByLabel("Starting prompt")).toHaveValue("Half a thought");
  await popup.getByRole("button", { name: "Close" }).click();
  await expect(popup).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("a new project is planned with an agent, from its client's page", async ({ page }) => {
  const errors = watchForErrors(page);
  const clientId = await addClient(page, "Smoke: planned client");
  const otherClientId = await addClient(page, "Smoke: another client");

  // No real terminal: the page is told whether one can run, and the socket's messages are collected.
  let enabled = true;
  await page.route("**/api/terminal", (route) =>
    route.fulfill({
      json: {
        enabled,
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

  // From one client's page straight to another's, as the search bar goes.
  await page.goto(`/clients/${otherClientId}`);
  await expect(page.getByLabel("Client name")).toHaveValue("Smoke: another client");
  await page.evaluate((path) => {
    history.pushState(null, "", path);
    dispatchEvent(new PopStateEvent("popstate"));
  }, `/clients/${clientId}`);
  await expect(page.getByLabel("Client name")).toHaveValue("Smoke: planned client");
  const open = page.getByRole("button", { name: "Initialize project", exact: true });
  const popup = page.getByRole("dialog", { name: "Initialize project" });
  const name = popup.getByLabel("Name");
  const description = popup.getByLabel("Description");
  await open.click();
  // It needs both.
  await name.fill("Smoke shop");
  await expect(popup.getByRole("button", { name: "Start planning" })).toBeDisabled();
  await description.fill("A shop for socks.\n\nWith a blog.");
  await expect(popup.getByRole("button", { name: "Start planning" })).toBeEnabled();

  // Closed by mistake, it still has what was typed.
  await popup.getByRole("button", { name: "Cancel" }).click();
  await expect(popup).toBeHidden();
  await open.click();
  await expect(name).toHaveValue("Smoke shop");
  await expect(description).toHaveValue("A shop for socks.\n\nWith a blog.");

  // The instructions are the ones in Settings at that moment, not when the page was opened.
  const change = (projectSetupPrompt: string | null) =>
    page.request.patch("/api/settings", { data: { projectSetupPrompt } });
  try {
    await change("Ask me three things.");
    await description.press("Control+Enter");
    await expect(popup).toBeHidden();
  } finally {
    await change(null);
  }

  // The chat is asked for with the best model and extra effort, on a task that has it all.
  await expect.poll(() => sent.filter((message) => message.type === "open")).toHaveLength(1);
  const message = sent.find((each) => each.type === "open")!;
  expect(message).toMatchObject({ model: "opus", effort: "xhigh" });
  const task = (await (await page.request.get(`/api/tasks/${message.taskId}`)).json()) as {
    title: string;
    clientId: number;
    agentAllowed: boolean;
    notes: { label: string; entries: { body: string }[] }[];
  };
  expect(task).toMatchObject({
    title: "Initialize project: Smoke shop",
    clientId,
    agentAllowed: true,
  });
  expect(task.notes.map((note) => [note.label, note.entries[0]?.body])).toEqual([
    ["Description", "A shop for socks.\n\nWith a blog."],
    ["Starting prompt", "Ask me three things."],
  ]);

  // Sent, so the pop-up starts empty the next time.
  const terminal = page.getByRole("dialog", { name: "Terminal" });
  await terminal.getByRole("button", { name: "Hide the terminal" }).click();
  await open.click();
  await expect(name).toHaveValue("");
  await expect(description).toHaveValue("");
  await name.fill("For this client only");
  await popup.getByRole("button", { name: "Cancel" }).click();

  // Back on the other client's page, that isn't there.
  await page.goBack();
  await expect(page.getByLabel("Client name")).toHaveValue("Smoke: another client");
  await open.click();
  await expect(name).toHaveValue("");

  // With the terminal off there's no agent to plan with.
  enabled = false;
  await page.goto(`/clients/${clientId}`);
  await expect(page.getByRole("button", { name: "Add project" })).toBeVisible();
  await expect(open).toHaveCount(0);

  // What the agent is told is in Settings, the app's own text until it's changed.
  await page.goto("/settings?tab=app");
  const card = page.getByTestId("project-setup-card");
  await expect(card.getByText("Built-in", { exact: true })).toBeVisible();
  await expect(card.getByRole("heading", { name: "Ask first" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("the terminal's own window takes a task once, and a new chat takes a prompt", async ({
  page,
  context,
}) => {
  const errors = watchForErrors(page);
  const id = await addTask(page, "Smoke: popped out terminal");

  // No real terminal, on every page: each page's socket messages are collected apart.
  await context.route("**/api/terminal", (route) =>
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
  await context.routeWebSocket("**/api/terminal", (socket) => {
    socket.onMessage((message) =>
      sent.push(JSON.parse(String(message)) as Record<string, unknown>),
    );
    socket.send(JSON.stringify({ type: "sessions", sessions: [] }));
  });
  const opens = () => sent.filter((message) => message.type === "open");

  // The top bar's terminal: a prompt for the new chat.
  await page.goto("/tasks");
  await page.getByRole("button", { name: "Open the terminal", exact: true }).click();
  const terminal = page.getByRole("dialog", { name: "Terminal" });
  await terminal.getByLabel("Prompt").fill("Look at the header\nthen tell me");
  await terminal.getByLabel("Prompt").press("Control+Enter");
  await expect.poll(() => opens().length).toBe(1);
  expect(opens()[0]).toMatchObject({ prompt: "Look at the header\nthen tell me" });
  await terminal.getByRole("button", { name: "Hide the terminal" }).click();

  // Two terminal pages, neither opened by this one, as after a reload or in an app wrapper.
  const windows = [await context.newPage(), await context.newPage()];
  for (const each of windows) await each.goto("/terminal");
  await expect(page.getByRole("button", { name: "Show the terminal's window" })).toBeVisible();

  await page.goto(`/tasks?task=${id}`);
  await expect(page.getByRole("button", { name: "Show the terminal's window" })).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Send to agent" }).click();
  const popup = page.getByRole("dialog", { name: `Send task #${id} to an agent` });
  // The folders used before are suggested.
  await popup.getByLabel("Also give it access to").click();
  await expect(page.getByRole("option", { name: "/tmp/workhub" })).toBeVisible();
  await popup.getByLabel("Also give it access to").press("Escape");
  await popup.getByRole("button", { name: "Mark it and send" }).click();

  await expect(page.getByText("Sent to the terminal, in its own window.")).toBeVisible();
  await expect.poll(() => opens().length).toBe(2);
  // Only one of the two pages opened it, and no third page appeared.
  await page.waitForTimeout(500);
  expect(opens()).toHaveLength(2);
  expect(opens()[1]).toMatchObject({ taskId: id });
  expect(context.pages()).toHaveLength(3);
  for (const each of windows) await each.close();
  expect(errors).toEqual([]);
});

test("several tasks are sent to one agent, in an order", async ({ page }) => {
  const errors = watchForErrors(page);
  const planned = await addTask(page, "Smoke: agents, planned");
  const made = await page.request.post("/api/tasks", {
    data: {
      title: "Smoke: agents, with a prompt",
      agentAllowed: true,
      notes: [{ label: "Starting prompt", body: "Fix it." }],
    },
  });
  const prompted = ((await made.json()) as { id: number }).id;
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

  await page.goto("/tasks?q=agents");
  await page.getByLabel(`Select #${planned}`).check();
  await page.getByLabel(`Select #${prompted}`).check();
  await page.getByRole("button", { name: "Send to agent…" }).click();
  const popup = page.getByRole("dialog", { name: "Send 2 tasks to an agent" });
  // In the order they were ticked. With no prompt a task is planned first, whatever is chosen.
  await expect(popup.getByLabel(`Plan #${planned} first`)).toBeDisabled();
  await popup.getByLabel(`Plan #${prompted} first`).check();
  const row = popup.locator(`[data-batch-task="${prompted}"]`);
  await expect(row.getByText("Fix it.")).toBeVisible();
  await row.getByRole("button", { name: "Change the prompt" }).click();
  await row.getByLabel(`Prompt for #${prompted}`).fill("Fix it well.");
  await popup.getByLabel("Shared instructions").fill("One branch for both.");
  // Moved to the top with the keyboard.
  await popup.getByRole("button", { name: `Drag #${prompted} to reorder it` }).focus();
  await page.keyboard.press("Space");
  await page.waitForTimeout(150);
  await page.keyboard.press("ArrowUp");
  await page.waitForTimeout(150);
  await page.keyboard.press("Space");
  await expect(popup.locator("[data-batch-task]").first()).toContainText("with a prompt");
  await popup.getByRole("button", { name: "Send 2 tasks" }).click();

  await expect
    .poll(() => sent.find((message) => message.type === "open"))
    .toMatchObject({
      tasks: [{ id: prompted, plan: true }, { id: planned }],
      sharedInstructions: true,
    });
  const read = async (id: number) =>
    (await (await page.request.get(`/api/tasks/${id}`)).json()) as {
      agentAllowed: boolean;
      notes: { label: string; entries: { body: string }[] }[];
    };
  expect((await read(planned)).agentAllowed).toBe(true);
  expect(
    (await read(prompted)).notes.map((note) => [note.label, note.entries.map((e) => e.body)]),
  ).toEqual([
    ["Starting prompt", ["Fix it well."]],
    ["Shared instructions", ["One branch for both."]],
  ]);
  expect(errors).toEqual([]);
});

test("several tasks are selected and changed together", async ({ page }) => {
  const errors = watchForErrors(page);
  const ids = [
    await addTask(page, "Smoke: batch one"),
    await addTask(page, "Smoke: batch two"),
    await addTask(page, "Smoke: batch three"),
  ];
  const read = async (id: number) =>
    (await (await page.request.get(`/api/tasks/${id}`)).json()) as {
      status: string;
      agentAllowed: boolean;
      parentId: number | null;
      parentTitle: string | null;
    };
  await page.goto("/tasks?q=batch");
  const bar = page.getByRole("toolbar", { name: "Selected tasks" });
  await expect(page.getByLabel(`Select #${ids[0]}`)).toBeVisible();
  await expect(bar).toHaveCount(0);

  const first = page.locator(`[data-task-row="${ids[0]}"]`);
  const before = (await first.boundingBox())!.y;
  await page.getByLabel(`Select #${ids[0]}`).check();
  await expect(bar.getByText("1 selected")).toBeVisible();
  // The bar comes after the list: showing it moves no rows.
  expect((await first.boundingBox())!.y).toBe(before);
  await bar.getByRole("button", { name: "Select all" }).click();
  await expect(bar.getByText("3 selected")).toBeVisible();
  await bar.getByRole("button", { name: "An agent can do this" }).click();
  await expect(bar.getByRole("button", { name: "Not for an agent" })).toBeVisible();
  for (const id of ids) expect((await read(id)).agentAllowed).toBe(true);

  // Two of them go under a new parent task, whose panel opens.
  await page.getByLabel(`Select #${ids[2]}`).uncheck();
  await bar.getByRole("button", { name: "Put under a task…" }).click();
  await page.getByLabel("Parent task's title").fill("Smoke: batch parent");
  await page.getByRole("button", { name: "Create and group" }).click();
  const panel = page.getByRole("dialog");
  await expect(panel.getByText("Subtasks (0/2)")).toBeVisible();
  expect((await read(ids[0]!)).parentTitle).toBe("Smoke: batch parent");
  const parentId = (await read(ids[0]!)).parentId!;
  await panel.locator(".mantine-Drawer-close").click();
  await expect(bar).toHaveCount(0);

  // The third joins them, picked from the open tasks.
  await page.getByLabel(`Select #${ids[2]}`).check();
  await bar.getByRole("button", { name: "Put under a task…" }).click();
  await page.getByText("Existing task").click();
  await page.getByRole("button", { name: `Put under #${parentId}` }).click();
  await expect(panel.getByText("Subtasks (0/3)")).toBeVisible();
  await panel.locator(".mantine-Drawer-close").click();

  // Done together with the parent, after asking about the subtasks.
  await page.getByLabel(`Select #${parentId}`).check();
  await bar.getByRole("button", { name: "Mark done" }).click();
  await page.getByRole("button", { name: "Mark them done too" }).click();
  await expect(bar).toHaveCount(0);
  for (const id of [parentId, ...ids]) expect((await read(id)).status).toBe("done");
  expect(errors).toEqual([]);
});

test("a click anywhere on a task's row opens it, but not one on its controls", async ({ page }) => {
  const errors = watchForErrors(page);
  const id = await addTask(page, "Smoke: rowclick");
  await page.goto("/tasks?q=rowclick");
  const row = page.locator(`main [data-task-row="${id}"]`);

  await page.getByLabel(`Select #${id}`).check();
  await row.getByRole("button", { name: "Mark task as done" }).hover();
  await expect(page).not.toHaveURL(/task=/);

  // The row's bottom edge, under the title: empty space on a row with nothing but a title.
  const { height, width } = (await row.boundingBox())!;
  const empty = { x: width / 2, y: height - 4 };
  await row.click({ position: empty });
  await expect(page).toHaveURL(new RegExp(`task=${id}`));
  await page.locator(".mantine-Drawer-close").click();
  await expect(page).not.toHaveURL(/task=/);

  // A pick in a menu opened from the row doesn't open the task.
  await row.getByRole("button", { name: /To do/ }).click();
  await page.getByRole("menuitem", { name: "In progress" }).click();
  await expect(row.getByRole("button", { name: /In progress/ })).toBeVisible();
  await expect(page).not.toHaveURL(/task=/);
  expect(errors).toEqual([]);
});

test("a task is put under another one from its panel", async ({ page }) => {
  const errors = watchForErrors(page);
  const parentId = await addTask(page, "Smoke: panel parent");
  const otherId = await addTask(page, "Smoke: panel other");
  const id = await addTask(page, "Smoke: panel child");
  const parentOf = async () =>
    ((await (await page.request.get(`/api/tasks/${id}`)).json()) as { parentId: number | null })
      .parentId;
  await page.goto(`/tasks?task=${id}`);
  const panel = page.getByRole("dialog").first();
  const actions = panel.getByRole("button", { name: "Actions" });
  await actions.click();
  await page.getByRole("menuitem", { name: "Put under a task…" }).click();
  await page.getByText("Existing task").click();
  await page.getByLabel("Search open tasks").fill("panel parent");
  await page.getByRole("button", { name: `Put under #${parentId}` }).click();
  // The parent's panel opens. It has subtasks now, so it can't go under another task.
  await expect(panel.getByText("Subtasks (0/1)")).toBeVisible();
  await actions.click();
  await expect(page.getByRole("menuitem", { name: "Put under a task…" })).toHaveCount(0);
  expect(await parentOf()).toBe(parentId);

  await page.goto(`/tasks?task=${id}`);
  await actions.click();
  // A subtask has a parent already, so going under another one is changing it.
  await expect(page.getByRole("menuitem", { name: "Put under a task…" })).toHaveCount(0);
  await page.getByRole("menuitem", { name: "Change parent task…" }).click();
  await page.getByText("Existing task").click();
  await page.getByLabel("Search open tasks").fill("panel other");
  await page.getByRole("button", { name: `Put under #${otherId}` }).click();
  await expect(panel.getByText("Subtasks (0/1)")).toBeVisible();
  expect(await parentOf()).toBe(otherId);

  await page.goto(`/tasks?task=${id}`);
  await actions.click();
  await page.getByRole("menuitem", { name: "Take out of its task" }).click();
  await expect(panel.getByText("subtask of")).toHaveCount(0);
  expect(await parentOf()).toBeNull();
  expect(errors).toEqual([]);
});

test("a task shows its earliest open subtask's due date", async ({ page }) => {
  const errors = watchForErrors(page);
  const parentId = await addTask(page, "Smoke: due parent");
  await page.request.post("/api/tasks", {
    data: { title: "Smoke: due part", parentId, dueDate: "2020-01-05" },
  });
  await page.goto("/tasks?q=due%20parent");
  await expect(page.getByText(/Subtask: \d+ days overdue/i)).toBeVisible();
  expect(errors).toEqual([]);
});

/** Makes a client through the API. */
async function addClient(page: Page, name: string): Promise<number> {
  const response = await page.request.post("/api/clients", { data: { name } });
  expect(response.ok()).toBe(true);
  return ((await response.json()) as { id: number }).id;
}

const taskOf = async (page: Page, id: number) =>
  (await (await page.request.get(`/api/tasks/${id}`)).json()) as {
    status: string;
    myDaySince: string | null;
    timerStartedAt: string | null;
  };

test("shortcuts open the New task form and the search, and leave typing alone", async ({
  page,
}) => {
  const errors = watchForErrors(page);
  await page.goto("/tasks");
  await expect(page.getByRole("heading", { name: "Tasks" })).toBeVisible();

  await page.keyboard.press("Shift+T");
  const title = page.getByRole("textbox", { name: "Title" });
  await expect(title).toBeFocused();
  await expect(title).toHaveValue("");
  await page.keyboard.press("Shift+T");
  await page.keyboard.press("/");
  await expect(title).toHaveValue("T/");
  // The first Escape leaves the field, the second closes the panel.
  await page.keyboard.press("Escape");
  await expect(title).not.toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.keyboard.press("/");
  const search = page.getByPlaceholder("Search", { exact: true });
  await expect(search).toBeFocused();
  await expect(search).toHaveValue("");

  // From another page, "/" goes to Tasks with the search box focused, once.
  await page.goto("/clients");
  await expect(page.getByRole("heading", { name: "Clients", exact: true })).toBeVisible();
  await page.keyboard.press("/");
  await expect(page).toHaveURL(/\/tasks$/);
  await expect(search).toBeFocused();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Tasks" })).toBeVisible();
  await expect(search).not.toBeFocused();

  // Ctrl+Shift+T goes to Tasks and Ctrl+Shift+C to Clients, from inside a text field too.
  await page.keyboard.press("Control+Shift+C");
  await expect(page).toHaveURL(/\/clients$/);
  await expect(page.getByRole("heading", { name: "Clients", exact: true })).toBeVisible();
  await page.keyboard.press("Control+Shift+T");
  await expect(page).toHaveURL(/\/tasks$/);
  await search.focus();
  await page.keyboard.press("Control+Shift+C");
  await expect(page).toHaveURL(/\/clients$/);

  // With the New task form open on another page, "/" stays, and so does what's typed.
  await page.goto("/my-day");
  await expect(page.getByRole("heading", { name: "My day" })).toBeVisible();
  await page.keyboard.press("Shift+T");
  await title.fill("Half-filled");
  const onMyDay = page.getByRole("checkbox", { name: "Also put it on My day" });
  await onMyDay.focus();
  await page.keyboard.press("/");
  await expect(onMyDay).toBeFocused();
  await expect(page).toHaveURL(/\/my-day\?task=new$/);
  await expect(title).toHaveValue("Half-filled");
  // The keys that go to a page do nothing then, from a field of the form either.
  await title.focus();
  await page.keyboard.press("Control+Shift+T");
  await page.keyboard.press("Control+Shift+C");
  await expect(title).toBeFocused();
  await expect(page).toHaveURL(/\/my-day\?task=new$/);
  await expect(title).toHaveValue("Half-filled");

  // "/" typed as Shift+7, as on a German keyboard, opens the search too.
  await page.goto("/tasks");
  await expect(page.getByRole("heading", { name: "Tasks" })).toBeVisible();
  await expect(search).not.toBeFocused();
  await page.evaluate(() => {
    const press = { key: "/", code: "Digit7", shiftKey: true, bubbles: true };
    document.body.dispatchEvent(new KeyboardEvent("keydown", press));
  });
  await expect(search).toBeFocused();
  await search.blur();

  await page.getByRole("heading", { name: "Tasks" }).click();
  await page.keyboard.press("Shift+/");
  const list = page.getByRole("dialog", { name: "Keyboard shortcuts" });
  await expect(list.getByText("Start or stop its timer")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(list).toBeHidden();

  // A clicked view keeps the focus, on a radio button: the keys are still the app's.
  await addTask(page, "Smoke: a row for the arrows");
  const all = page.getByRole("radio", { name: "All", exact: true });
  await page.locator("label").filter({ hasText: /^All$/ }).click();
  await expect(all).toBeFocused();
  await expect(page).toHaveURL(/view=all/);
  await expect(page.getByText("Smoke: a row for the arrows")).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await expect(page.locator("main [data-task-row]:focus-visible")).toHaveCount(1);
  await expect(all).toBeChecked();
  await expect(page).toHaveURL(/view=all/);
  await page
    .locator("label")
    .filter({ hasText: /^Open$/ })
    .click();
  await expect(page.getByRole("radio", { name: "Open", exact: true })).toBeFocused();
  await page.keyboard.press("Shift+T");
  await expect(title).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(title).not.toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // Escape leaves the search box, which keeps its text, and the shortcuts work again.
  await addTask(page, "Leave: one");
  await addTask(page, "Leave: two");
  await page.keyboard.press("/");
  await page.keyboard.type("Leave:");
  const rows = page.locator("main [data-task-row]");
  await expect(rows).toHaveCount(2);
  await page.keyboard.press("Escape");
  await expect(search).not.toBeFocused();
  await expect(search).toHaveValue("Leave:");
  await page.keyboard.press("Shift+T");
  await expect(title).toBeFocused();
  await expect(title).toHaveValue("");
  await page.keyboard.press("Escape");
  await expect(title).not.toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // The down arrow goes from the search to the first task, whichever was highlighted before.
  await page.keyboard.press("/");
  await page.keyboard.press("ArrowDown");
  await expect(rows.first()).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(rows.nth(1)).toBeFocused();
  await page.keyboard.press("/");
  await page.keyboard.press("ArrowUp");
  await expect(search).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(rows.first()).toBeFocused();
  // With no task to go to, the focus stays in the box.
  await search.fill("Leave: nothing");
  await expect(rows).toHaveCount(0);
  await page.keyboard.press("ArrowDown");
  await expect(search).toBeFocused();
  expect(errors).toEqual([]);
});

test("the arrows highlight tasks, and the shortcuts work on the highlighted one", async ({
  page,
}) => {
  const errors = watchForErrors(page);
  const clientId = await addClient(page, "Keys client");
  const ids: number[] = [];
  for (const title of ["Keys: older", "Keys: newer"]) {
    const response = await page.request.post("/api/tasks", { data: { title, clientId } });
    ids.push(((await response.json()) as { id: number }).id);
  }
  const [older, newer] = ids as [number, number];
  // The client's page lists just these two, the newer one first.
  await page.goto(`/clients/${clientId}`);
  const row = (id: number) => page.locator(`main [data-task-row="${id}"]`);
  await expect(row(older)).toBeVisible();

  await page.keyboard.press("ArrowDown");
  await expect(row(newer)).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(row(older)).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(row(older)).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(row(newer)).toBeFocused();

  // Status: the menu opens, works with the arrows and Enter, and focus comes back to the row.
  await page.keyboard.press("Shift+C");
  await expect(page.getByRole("menu")).toBeVisible();
  // The menu takes the focus a moment after it opens.
  await expect(page.locator("[role='menu']:focus-within")).toHaveCount(1);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect.poll(async () => (await taskOf(page, newer)).status).not.toBe("todo");
  await expect(row(newer)).toBeFocused();

  await page.keyboard.press("Shift+M");
  await expect.poll(async () => (await taskOf(page, newer)).myDaySince).not.toBeNull();

  await page.keyboard.press("Shift+S");
  await expect.poll(async () => (await taskOf(page, newer)).timerStartedAt).not.toBeNull();
  await expect(row(newer).getByRole("button", { name: /Stop the timer/ })).toBeVisible();
  await page.keyboard.press("Shift+S");
  await expect(page.getByLabel("What did you do?")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await taskOf(page, newer)).timerStartedAt).toBeNull();
  await expect(row(newer)).toBeFocused();

  await page.keyboard.press("Enter");
  const panel = page.getByRole("dialog");
  await expect(panel.getByText(`Task #${newer}`)).toBeVisible();

  // In the drawer the shortcuts act on the open task, even with its Time section folded, which
  // still shows the timer.
  await panel.getByRole("button", { name: "Time", exact: true }).click();
  await expect(panel.getByRole("button", { name: "Start timer" })).toBeVisible();
  await page.keyboard.press("Shift+S");
  await expect.poll(async () => (await taskOf(page, newer)).timerStartedAt).not.toBeNull();
  await page.request.post(`/api/tasks/${newer}/timer/stop`, { data: {} });
  expect(errors).toEqual([]);
});

test.describe("with the keyboard on a wide window", () => {
  test.use({ viewport: { width: 1600, height: 900 } });

  test("the task panel follows the arrows", async ({ page }) => {
    const errors = watchForErrors(page);
    const clientId = await addClient(page, "Follow client");
    const ids: number[] = [];
    for (const title of ["Follow: older", "Follow: newer"]) {
      const response = await page.request.post("/api/tasks", { data: { title, clientId } });
      ids.push(((await response.json()) as { id: number }).id);
    }
    const [older, newer] = ids as [number, number];
    await page.goto(`/clients/${clientId}`);
    await page.getByRole("button", { name: `#${newer} – Follow: newer` }).click();
    const panel = page.getByRole("complementary", { name: "Task panel" });
    await expect(panel.getByText(`Task #${newer}`)).toBeVisible();

    await page.keyboard.press("ArrowDown");
    await expect(page.locator(`main [data-task-row="${older}"]`)).toBeFocused();
    await expect(panel.getByText(`Task #${older}`)).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`task=${older}`));

    // From the Tasks search the panel follows too, and the first Escape only leaves the box.
    await page.goto(`/tasks?q=Follow&task=${older}`);
    await expect(panel.getByText(`Task #${older}`)).toBeVisible();
    const search = page.getByPlaceholder("Search", { exact: true });
    const first = page.locator("main [data-task-row]").first();
    await expect(first).toHaveAttribute("data-task-row", String(newer));
    await page.keyboard.press("/");
    await page.keyboard.press("ArrowDown");
    await expect(first).toBeFocused();
    await expect(panel.getByText(`Task #${newer}`)).toBeVisible();
    await page.keyboard.press("/");
    await page.keyboard.press("Escape");
    await expect(search).not.toBeFocused();
    await expect(panel).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`task=${newer}`));
    await page.keyboard.press("Escape");
    await expect(page).not.toHaveURL(/task=/);
    expect(errors).toEqual([]);
  });

  test("the arrows go on from a row clicked with the mouse", async ({ page }) => {
    const errors = watchForErrors(page);
    const clientId = await addClient(page, "Click client");
    for (const title of ["Click: one", "Click: two", "Click: three"]) {
      await page.request.post("/api/tasks", { data: { title, clientId } });
    }
    await page.goto(`/clients/${clientId}`);
    const rows = page.locator("main [data-task-row]");
    await expect(rows).toHaveCount(3);
    const [first, second, third] = await rows.evaluateAll((elements) =>
      elements.map((element) => Number(element.getAttribute("data-task-row"))),
    );
    const row = (id: number) => page.locator(`main [data-task-row="${id}"]`);

    await page.keyboard.press("ArrowDown");
    await expect(row(first!)).toBeFocused();
    await row(second!)
      .getByRole("button", { name: new RegExp(`^#${second} –`) })
      .click();
    const panel = page.getByRole("complementary", { name: "Task panel" });
    await expect(panel.getByText(`Task #${second}`)).toBeVisible();

    await page.keyboard.press("Shift+M");
    await expect.poll(async () => (await taskOf(page, second!)).myDaySince).not.toBeNull();
    expect((await taskOf(page, first!)).myDaySince).toBeNull();
    await page.keyboard.press("ArrowDown");
    await expect(row(third!)).toBeFocused();
    expect(errors).toEqual([]);
  });

  test("a section's keys held with the arrows fold the open task's sections", async ({ page }) => {
    const errors = watchForErrors(page);
    const clientId = await addClient(page, "Fold client");
    const ids: number[] = [];
    for (const title of ["Fold: older", "Fold: newer"]) {
      const response = await page.request.post("/api/tasks", { data: { title, clientId } });
      ids.push(((await response.json()) as { id: number }).id);
    }
    const [older, newer] = ids as [number, number];
    await page.goto(`/clients/${clientId}`);
    const row = (id: number) => page.locator(`main [data-task-row="${id}"]`);
    await expect(row(older)).toBeVisible();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    const panel = page.getByRole("complementary", { name: "Task panel" });
    await expect(panel.getByText(`Task #${newer}`)).toBeVisible();
    const title = (section: string) =>
      panel.locator(`[data-section="${section}"] [data-fold-title]`);
    const details = title("details");
    await expect(details).toHaveAttribute("aria-expanded", "false");

    // Held: several arrows work, and one that asks for what's there already changes nothing.
    await page.keyboard.down("Alt");
    await page.keyboard.down("d");
    await expect(details).toHaveAttribute("aria-expanded", "false");
    for (const [arrow, open] of [
      ["ArrowDown", "true"],
      ["ArrowDown", "true"],
      ["ArrowUp", "false"],
      ["ArrowRight", "true"],
      ["ArrowLeft", "true"],
      ["ArrowRight", "false"],
    ] as const) {
      await page.keyboard.press(arrow);
      await expect(details).toHaveAttribute("aria-expanded", open);
    }
    // An arrow held down switches once.
    await page.keyboard.down("ArrowRight");
    await page.keyboard.down("ArrowRight");
    await page.keyboard.up("ArrowRight");
    await expect(details).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.up("d");
    await page.keyboard.up("Alt");
    // None of that moved the highlight.
    await expect(row(newer)).toBeFocused();

    // Pressed and let go, then the arrow: the first one ends it.
    await page.keyboard.press("Alt+h");
    await page.keyboard.press("ArrowDown");
    await expect(title("history")).toHaveAttribute("aria-expanded", "true");
    await expect(panel.locator('[data-section="history"]')).toBeInViewport({ ratio: 0.9 });
    await page.keyboard.press("ArrowUp");
    await expect(title("history")).toHaveAttribute("aria-expanded", "true");

    // Once the moment is over the arrows are the list's again, held down too.
    await page.keyboard.press("Alt+c");
    await page.waitForTimeout(1200);
    await page.keyboard.down("ArrowDown");
    await page.keyboard.down("ArrowDown");
    await page.keyboard.up("ArrowDown");
    await expect(title("checklist")).toHaveAttribute("aria-expanded", "true");
    await expect(row(older)).toBeFocused();
    expect(errors).toEqual([]);
  });
});

test("the command bar finds a task and a client", async ({ page }) => {
  // Without a graphics card the bar's glass is drawn in software, which takes most of the usual
  // time limit.
  test.slow();
  const errors = watchForErrors(page);
  const clientId = await addClient(page, "Łódź Bakery");
  const id = await addTask(page, "Smoke: polish the zeppelin");
  // A finished one that matches too: the open one comes first, so Enter opens it.
  const done = await addTask(page, "Smoke: paint the zeppelin");
  await page.request.patch(`/api/tasks/${done}`, { data: { status: "done" } });
  await page.goto("/tasks");
  await expect(page.getByRole("heading", { name: "Tasks" })).toBeVisible();
  const bar = page.getByRole("dialog", { name: "Go to a task, client, project or page" });
  const input = bar.getByRole("combobox");
  const chosen = bar.getByRole("option", { selected: true });

  await page.keyboard.press("ControlOrMeta+/");
  await expect(input).toBeFocused();
  await page.keyboard.press("ControlOrMeta+/");
  await expect(bar).toHaveCount(0);

  // Enter at once waits for the tasks of what was typed.
  await page.keyboard.press("ControlOrMeta+/");
  await input.fill("zeppelin");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`task=${id}`));
  await expect(bar).toHaveCount(0);
  await expect(page.getByRole("dialog").getByText(`Task #${id}`)).toBeVisible();

  // Over the drawer too; Escape closes only the bar.
  await page.keyboard.press("ControlOrMeta+/");
  await expect(input).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(bar).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`task=${id}`));

  await page.goto("/tasks");
  const button = page.getByRole("button", { name: "Go to a task, client or page" });
  await button.click();
  await expect(input).toBeFocused();
  // Ctrl+1 to Ctrl+4 look in one layer; the task opened a moment ago is listed with nothing typed.
  await page.keyboard.press("Control+1");
  await expect(chosen).toContainText("polish the zeppelin");
  await input.fill("lodz bak");
  await page.keyboard.press("Control+2");
  await expect(bar.getByRole("button", { name: "Clients", pressed: true })).toBeVisible();
  await expect(chosen).toContainText("Łódź Bakery");
  await expect(bar.getByRole("option")).toHaveCount(1);
  // The same keys again look in everything.
  await page.keyboard.press("Control+2");
  await expect(bar.getByRole("button", { name: "Clients", pressed: true })).toHaveCount(0);
  await expect(bar.getByRole("option", { name: /Show all matches/ })).toBeVisible();
  // Escape closes it even with text typed, and focus goes back.
  await page.keyboard.press("Escape");
  await expect(bar).toHaveCount(0);
  await expect(button).toBeFocused();

  await page.keyboard.press("ControlOrMeta+/");
  await input.fill("lodz bak");
  await expect(chosen).toContainText("Łódź Bakery");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/clients/${clientId}$`));

  // What opens something else: it takes over from the bar.
  await page.keyboard.press("ControlOrMeta+/");
  await input.fill("keyboard short");
  await expect(chosen).toContainText("Keyboard shortcuts");
  await page.keyboard.press("Enter");
  const list = page.getByRole("dialog", { name: "Keyboard shortcuts" });
  await expect(list).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(list).toBeHidden();
  await page.keyboard.press("ControlOrMeta+/");
  await input.fill("new task");
  await bar.getByRole("option", { name: /^New task Shift\+T/ }).click();
  await expect(page.getByRole("textbox", { name: "Title" })).toBeFocused();
  expect(errors).toEqual([]);
});

test("the search bar's shortcuts can be changed in Settings", async ({ page }) => {
  test.slow(); // The bar's glass, as above.
  const errors = watchForErrors(page);
  await page.goto("/settings?tab=app");
  const card = page.getByTestId("shortcuts-card");
  const change = card.getByRole("button", { name: /^Change the keys for Look only in clients/ });
  await change.click();
  await page.keyboard.press("Alt+9");
  await expect(change).toHaveAccessibleName("Change the keys for Look only in clients, now Alt 9");

  await page.keyboard.press("ControlOrMeta+/");
  const bar = page.getByRole("dialog", { name: "Go to a task, client, project or page" });
  const clients = bar.getByRole("button", { name: "Clients", pressed: true });
  // Drawn in software, the glass's first frame can hold the page for longer than an expect
  // waits. The captions come after it.
  await bar.locator("[data-glass-host][data-glass-ready]").waitFor();
  await expect(bar.getByText("Alt 9")).toBeVisible();
  await page.keyboard.press("Control+2");
  await expect(clients).toHaveCount(0);
  await page.keyboard.press("Alt+9");
  await expect(clients).toBeVisible();
  expect(errors).toEqual([]);
});

test("Enter after the arrows opens the highlighted row, not the first to arrive", async ({
  page,
}) => {
  test.slow(); // The bar's glass, as above.
  const errors = watchForErrors(page);
  await addTask(page, "Smoke: feed the quokka");
  // The search for the typed text is on its way until released.
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/api\/tasks\?.*q=quokka/, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto("/tasks");
  await expect(page.getByRole("heading", { name: "Tasks" })).toBeVisible();
  await page.keyboard.press("ControlOrMeta+/");
  const bar = page.getByRole("dialog", { name: "Go to a task, client, project or page" });
  const chosen = bar.getByRole("option", { selected: true });
  await bar.getByRole("combobox").fill("quokka");
  await expect(chosen).toContainText('New task "quokka"');
  await page.keyboard.press("ArrowDown");
  await expect(chosen).toContainText("Show all matches");
  await page.keyboard.press("Enter");
  release();
  await expect(page).toHaveURL(/\/tasks\?view=all&q=quokka$/);
  await expect(bar).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("keys given to an action win over another's default", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/settings?tab=app");
  // As saved before Ctrl+/ became the search bar's default.
  await page.evaluate(() => localStorage.setItem("workhub.shortcuts", '{"newTask":"Mod+/"}'));
  await page.reload();
  const card = page.getByTestId("shortcuts-card");
  const bar = card.getByRole("button", { name: /^Change the keys for Open the search bar/ });
  const back = card.getByRole("button", { name: /^Back to the default keys for Open the search/ });
  await expect(bar).toHaveText("Off");
  await back.click();
  await expect(card.getByRole("alert")).toContainText('already used by "New task"');
  // The other back to its own default, and this one is back too.
  await card.getByRole("button", { name: "Back to the default keys for New task" }).click();
  await expect(bar).toHaveAccessibleName("Change the keys for Open the search bar, now Ctrl /");
  await expect(card.getByRole("button", { name: "Reset all" })).toHaveCount(0);

  await page.evaluate(() => localStorage.setItem("workhub.shortcuts", '{"newTask":"Mod+/"}'));
  await page.reload();
  await expect(bar).toHaveText("Off");
  await page.keyboard.press("ControlOrMeta+/");
  await expect(page.getByRole("textbox", { name: "Title" })).toBeFocused();
  await page.goto("/settings?tab=app");
  await card.getByRole("button", { name: "Reset all" }).click();
  await expect(bar).toHaveAccessibleName("Change the keys for Open the search bar, now Ctrl /");
  expect(errors).toEqual([]);
});

test("shortcuts are changed in Settings", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/settings?tab=app");
  const card = page.getByTestId("shortcuts-card");
  const change = card.getByRole("button", { name: /^Change the keys for New task/ });
  await expect(card.getByRole("button", { name: "Reset all" })).toHaveCount(0);

  // Another action's keys are refused.
  await change.click();
  await page.keyboard.press("Control+/");
  await expect(card.getByRole("alert")).toContainText("Open the search bar");
  await expect(page.getByPlaceholder("Go to a task, client, project or page")).toHaveCount(0);

  await change.click();
  await page.keyboard.press("Control+Alt+J");
  await expect(change).toHaveAccessibleName("Change the keys for New task, now Ctrl Alt J");

  await page.goto("/tasks");
  await expect(page.getByRole("heading", { name: "Tasks" })).toBeVisible();
  await page.keyboard.press("Shift+T");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.keyboard.press("Control+Alt+J");
  // Alt combinations are left alone while typing, so this is from the page itself.
  await expect(page.getByRole("dialog").getByText("New task", { exact: true })).toBeVisible();

  await page.goto("/settings?tab=app");
  await card.getByRole("button", { name: "Reset all" }).click();
  await expect(change).toHaveAccessibleName("Change the keys for New task, now Shift T");
  await page.goto("/tasks");
  await expect(page.getByRole("heading", { name: "Tasks" })).toBeVisible();
  await page.keyboard.press("Shift+T");
  await expect(page.getByRole("textbox", { name: "Title" })).toBeFocused();

  // A page without keys can be given some, and have them taken away again.
  await page.goto("/settings?tab=app");
  const dashboard = card.getByRole("button", { name: /^Change the keys for Dashboard/ });
  await expect(dashboard).toHaveText("Not set");
  const off = card.getByRole("button", { name: "Switch off the keys for Dashboard" });
  await expect(off).toHaveCount(0);
  await dashboard.click();
  await page.keyboard.press("Control+Alt+B");
  await expect(dashboard).toHaveAccessibleName("Change the keys for Dashboard, now Ctrl Alt B");
  await expect(
    card.getByRole("button", { name: "Back to the default keys for Dashboard" }),
  ).toHaveCount(0);
  await page.getByRole("heading", { name: "Keyboard shortcuts" }).click();
  await page.keyboard.press("Control+Alt+B");
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto("/settings?tab=app");
  await off.click();
  await expect(dashboard).toHaveText("Not set");
  await expect(card.getByRole("button", { name: "Reset all" })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("the keys that fold sections leave typing alone, and can be changed", async ({ page }) => {
  const errors = watchForErrors(page);
  const id = await addTask(page, "Fold: typed");
  await page.goto("/settings?tab=app");
  const card = page.getByTestId("shortcuts-card");
  const change = card.getByRole("button", { name: /^Change the keys for Notes/ });
  await change.click();
  await page.keyboard.press("Control+Alt+J");
  await expect(change).toHaveAccessibleName("Change the keys for Notes, now Ctrl Alt J");

  await page.goto(`/tasks?task=${id}`);
  const panel = page.getByRole("dialog");
  const title = (section: string) => panel.locator(`[data-section="${section}"] [data-fold-title]`);
  await expect(title("notes")).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Control+Alt+J");
  await page.keyboard.press("ArrowUp");
  await expect(title("notes")).toHaveAttribute("aria-expanded", "false");

  // Option types letters in a field.
  await title("details").click();
  const link = panel.getByRole("textbox", { name: "Link to the task in the CRM" });
  await link.click();
  await page.keyboard.press("Alt+d");
  await page.keyboard.press("ArrowUp");
  await expect(title("details")).toHaveAttribute("aria-expanded", "true");
  await expect(link).toBeFocused();

  // A click ends the chord: the arrow is the field's.
  await link.blur();
  await page.keyboard.press("Alt+d");
  await link.click();
  await page.keyboard.press("ArrowUp");
  await expect(title("details")).toHaveAttribute("aria-expanded", "true");

  // Folding a section with the focus in it leaves the focus on its title.
  await panel.getByRole("switch").focus();
  await page.keyboard.press("Alt+d");
  await page.keyboard.press("ArrowUp");
  await expect(title("details")).toBeFocused();
  await expect(title("details")).toHaveAttribute("aria-expanded", "false");
  expect(errors).toEqual([]);
});

test("a row is still reordered with Space and the arrows", async ({ page }) => {
  const errors = watchForErrors(page);
  const clientId = await addClient(page, "Order client");
  for (const title of ["Order: older", "Order: newer"]) {
    await page.request.post("/api/tasks", { data: { title, clientId } });
  }
  await page.goto(`/clients/${clientId}`);
  const rows = page.getByRole("main").getByRole("button", { name: /– Order: / });
  await expect(rows).toHaveText([/newer/, /older/]);

  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Space");
  await page.waitForTimeout(150);
  await page.keyboard.press("ArrowDown");
  await page.waitForTimeout(150);
  // Enter drops the row, and doesn't open it.
  await page.keyboard.press("Enter");
  await expect(rows).toHaveText([/older/, /newer/]);
  await expect(page).not.toHaveURL(/task=/);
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
  await page.request.post(`/api/task-notes/${id}/entries`, {
    data: { body: `The later entry\n\n${long.replaceAll("Line", "Row")}` },
  });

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

test("folded Notes and Time still say what's in them", async ({ page }) => {
  const errors = watchForErrors(page);
  const id = await addTask(page, "Smoke: folded sections");
  await page.request.post(`/api/tasks/${id}/notes`, {
    data: { label: "Findings", body: "One" },
  });

  await page.goto(`/tasks?task=${id}`);
  const panel = page.getByRole("dialog");
  await panel.getByRole("button", { name: "Notes (1)" }).click();
  await panel.getByRole("button", { name: "Time", exact: true }).click();
  await expect(panel.getByRole("button", { name: "Notes (1)" })).toBeVisible();
  await expect(panel.getByText("No time tracked yet")).toBeVisible();
  await panel.getByRole("button", { name: "Start timer" }).click();
  await expect(
    panel.getByRole("button", { name: new RegExp(`Stop the timer of #${id}`) }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test("a client's cards fold, and start folded when there's room for one column only", async ({
  page,
}) => {
  const errors = watchForErrors(page);
  const client = await page.request.post("/api/clients", { data: { name: "Smoke narrow" } });
  const { id } = (await client.json()) as { id: number };
  await page.setViewportSize({ width: 900, height: 800 });
  await page.goto(`/clients/${id}`);

  const passport = page.getByRole("button", { name: "Passport" });
  await expect(passport).toHaveAttribute("aria-expanded", "false");
  await passport.click();
  await expect(page.getByRole("button", { name: "Edit" })).toBeVisible();

  // With room for two columns they start open, fold too, and stay as left.
  await page.setViewportSize({ width: 1300, height: 800 });
  await expect(page.getByRole("button", { name: "Add project" })).toBeVisible();
  const projects = page.getByRole("button", { name: "Projects" });
  await projects.click();
  await page.reload();
  await expect(projects).toHaveAttribute("aria-expanded", "false");
  await expect(passport).toHaveAttribute("aria-expanded", "true");
  expect(errors).toEqual([]);
});

test("a task panel's sections are dragged by their titles, for that task alone", async ({
  page,
}) => {
  const errors = watchForErrors(page);
  const first = await addTask(page, "Smoke: sections moved");
  const second = await addTask(page, "Smoke: sections as they start");
  const panel = page.getByRole("dialog");
  const titles = () =>
    panel
      .locator("[data-section] [data-fold-title]")
      .evaluateAll((all) => all.map((title) => title.textContent?.trim().split(" ")[0]));
  const atFirst = ["Details", "Checklist", "Subtasks", "Time", "Notes", "History"];

  await page.goto(`/tasks?task=${first}`);
  await expect.poll(titles).toEqual(atFirst);

  // Dragging Notes up onto Checklist moves it there, and doesn't fold it.
  const notes = panel.getByRole("button", { name: "Notes", exact: true });
  const from = (await notes.boundingBox())!;
  const to = (await panel.getByRole("button", { name: "Checklist" }).boundingBox())!;
  await page.mouse.move(from.x + 20, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + 20, to.y + to.height / 2, { steps: 10 });
  await page.mouse.up();
  const moved = ["Details", "Notes", "Checklist", "Subtasks", "Time", "History"];
  await expect.poll(titles).toEqual(moved);
  await expect(notes).toHaveAttribute("aria-expanded", "true");

  // A click still folds, and the order is this task's own. The drag library swallows clicks for
  // 50 ms after a drop, which no hand is quick enough to notice.
  await page.waitForTimeout(100);
  await notes.click();
  await expect(notes).toHaveAttribute("aria-expanded", "false");
  await page.goto(`/tasks?task=${second}`);
  await expect.poll(titles).toEqual(atFirst);
  await page.goto(`/tasks?task=${first}`);
  await expect.poll(titles).toEqual(moved);
  expect(errors).toEqual([]);
});

test.describe("closing the task panel", () => {
  test.use({ viewport: { width: 1600, height: 900 } });

  test("Escape leaves a field first; a second click on the task or one beside it closes", async ({
    page,
  }) => {
    const errors = watchForErrors(page);
    const id = await addTask(page, "Smoke: close the panel");
    await page.request.post(`/api/tasks/${id}/notes`, {
      data: { label: "Findings", body: "One" },
    });
    await page.goto("/tasks");
    const row = page.getByRole("button", { name: `#${id} – Smoke: close the panel` });
    const panel = page.getByRole("complementary", { name: "Task panel" });
    // The address changes before the panel has, so each step waits for the panel itself: a closed
    // one is inert (and then has no role to be found by).
    const aside = page.locator("aside[data-task-panel]");
    const opened = () => expect(aside).not.toHaveAttribute("inert");
    const closed = () => expect(aside).toHaveAttribute("inert");

    await row.click();
    await opened();
    const entry = panel.getByRole("textbox", { name: "New entry in Findings" });
    await entry.fill("Half written");
    await entry.press("Escape");
    await expect(entry).not.toBeFocused();
    await expect(entry).toHaveValue("Half written");
    await expect(page).toHaveURL(/task=/);
    await page.keyboard.press("Escape");
    await closed();
    await expect(page).not.toHaveURL(/task=/);

    await row.click();
    await opened();
    await row.click();
    await closed();

    await row.click();
    await opened();
    // The page's heading does nothing of its own.
    await page.getByRole("heading", { name: "Tasks" }).click();
    await closed();
    await expect(page).not.toHaveURL(/task=/);
    expect(errors).toEqual([]);
  });
});

test("a long time entry unfolds on its own, and Show all can be undone", async ({ page }) => {
  const errors = watchForErrors(page);
  const id = await addTask(page, "Smoke: many time entries");
  for (let day = 1; day <= 7; day++) {
    await page.request.post(`/api/tasks/${id}/time-entries`, {
      data: {
        startedAt: `2026-01-0${day}T10:00:00.000Z`,
        endedAt: `2026-01-0${day}T11:00:00.000Z`,
        note: day === 7 ? "A long note about what was done. ".repeat(8) : `Day ${day}`,
      },
    });
  }
  await page.goto(`/tasks?task=${id}`);
  const panel = page.getByRole("dialog");

  // A single long note has its own button, and no Expand all.
  await expect(panel.getByRole("button", { name: /^Expand all/ })).toHaveCount(0);
  await panel.getByRole("button", { name: "Show the whole note" }).click();
  await panel.getByRole("button", { name: "Show less of this note" }).click();

  await panel.getByRole("button", { name: "Show all, 2 older entries" }).click();
  await expect(panel.getByText("Day 1", { exact: true })).toBeVisible();
  await panel.getByRole("button", { name: "Show only the latest 5" }).click();
  await expect(panel.getByText("Day 1", { exact: true })).toHaveCount(0);

  // With two long ones there's Expand all, and after it each can still be folded on its own.
  await page.request.post(`/api/tasks/${id}/time-entries`, {
    data: {
      startedAt: "2026-01-08T10:00:00.000Z",
      endedAt: "2026-01-08T11:00:00.000Z",
      note: "Another long note about what was done. ".repeat(8),
    },
  });
  await page.reload();
  await panel.getByRole("button", { name: /^Expand all/ }).click();
  const less = panel.getByRole("button", { name: "Show less of this note" });
  await expect(less).toHaveCount(2);
  await less.first().click();
  await expect(less).toHaveCount(1);
  await expect(panel.getByRole("button", { name: /^Expand all/ })).toBeVisible();
  expect(errors).toEqual([]);
});

for (const [where, width] of [
  ["beside the page", 1600],
  ["over the page", 1100],
] as const) {
  test.describe(`a time entry's fields, with the panel ${where}`, () => {
    test.use({ viewport: { width, height: 900 } });

    test("Escape leaves each field and keeps the entry's form open", async ({ page }) => {
      const errors = watchForErrors(page);
      const id = await addTask(page, `Smoke: escape ${where}`);
      await page.goto(`/tasks?task=${id}`);
      await page.getByRole("button", { name: "Add time by hand" }).click();
      const note = page.getByRole("textbox", { name: "What did you do?" });
      const hour = page.locator("[data-autofocus]").first();
      const day = page.getByRole("button", { name: "Day", exact: true });
      const stillOpen = async () => {
        await expect(note).toBeVisible();
        await expect(page).toHaveURL(/task=/);
      };

      for (const field of [hour, note]) {
        await field.click();
        await expect(field).toBeFocused();
        await page.keyboard.press("Escape");
        await expect(field).not.toBeFocused();
        // A time's list of hours goes with it.
        await expect(page.locator(".mantine-TimePicker-dropdown:visible")).toHaveCount(0);
        await stillOpen();
      }

      // The day's reels, from the field and from inside them.
      for (const inside of [false, true]) {
        await day.click();
        const reel = page.getByRole("listbox", { name: "Month" });
        await expect(reel).toBeVisible();
        if (inside) await reel.focus();
        await page.keyboard.press("Escape");
        await expect(reel).toBeHidden();
        await expect(day).not.toBeFocused();
        await stillOpen();
      }

      // Safari doesn't focus a clicked button, so this click doesn't either.
      await day.dispatchEvent("click");
      const reel = page.getByRole("listbox", { name: "Month" });
      await expect(reel).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(reel).toBeHidden();
      await stillOpen();

      await page.keyboard.press("Escape");
      await expect(page).not.toHaveURL(/task=/);
      expect(errors).toEqual([]);
    });
  });
}
