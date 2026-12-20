import { expect, test, type Page } from "@playwright/test";

/**
 * Smoke tests: every page opens, and the main things work in a real browser: adding a task,
 * its timer, and the task panel beside the list. They run on an empty in-memory database (see
 * playwright.config.ts), so each test makes the data it needs.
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
