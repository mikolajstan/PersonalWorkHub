import { expect, test, type Page } from "@playwright/test";

/**
 * Smoke tests: every page opens, and the main things work in a real browser: adding a task,
 * its timer, My day, the task panel beside the list, its quick links, tag links and the morning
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

// Last, as its overdue task would make the summary come up in the tests after it.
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
