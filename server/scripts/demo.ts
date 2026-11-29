// Demo data: a separate database full of made-up clients, projects and tasks, to see what the app
// looks like once it's in use. Run it from the repository root:
//
//   npm run demo
//
// It rebuilds data/demo.sqlite from scratch, so the dates always fit today, then starts the app
// on that file at http://localhost:5310. Your own database, data/workhub.sqlite, isn't opened at
// all. Stop it with Ctrl+C; `npm run dev` brings back your own data.

import { spawn } from "node:child_process";
import { rmSync } from "node:fs";
import path from "node:path";
import type { Color, TaskCreate, TaskStatus } from "@workhub/shared";
import { asc, eq } from "drizzle-orm";
import { ROOT_DIR } from "../src/config";
import { openDatabase } from "../src/db";
import { checklistItems, taskEvents, tasks } from "../src/db/schema";
import { createClient, setClientDeleted } from "../src/services/clients";
import { listGroups } from "../src/services/groups";
import { createProject } from "../src/services/projects";
import { createTag } from "../src/services/tags";
import { createTask, listTasks, updateTask } from "../src/services/tasks";

const DEMO_DB = "data/demo.sqlite";

// Start from an empty file. SQLite keeps two helper files next to it (-wal and -shm).
const file = path.join(ROOT_DIR, DEMO_DB);
for (const suffix of ["", "-wal", "-shm"]) rmSync(file + suffix, { force: true });
// Opening it creates the tables and the three starting groups, as for a new user.
const { db, sqlite } = openDatabase(file);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Made-up numbers between 0 and 1 that are the same on every run, so the demo always looks alike. */
function randomNumbers(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const random = randomNumbers(2026);
const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)]!;

const NOW = Date.now();
const DAY = 24 * 60 * 60 * 1000;
/** The moment `days` days ago. Fractions work: 0.5 is twelve hours ago. */
const daysAgo = (days: number) => new Date(NOW - days * DAY);
const minutesFromNow = (minutes: number) => new Date(NOW + minutes * 60 * 1000);
/** A calendar date on this computer, `offset` days from today, e.g. "2026-12-01". */
function dateFromToday(offset: number): string {
  const date = new Date(NOW);
  date.setDate(date.getDate() + offset);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
/** Tomorrow at 9:00 on this computer. */
function tomorrowAtNine(): Date {
  const date = new Date(NOW);
  date.setDate(date.getDate() + 1);
  date.setHours(9, 0, 0, 0);
  return date;
}

interface History {
  /** When the task was created. */
  created: Date;
  /** Its status changes after that, oldest first. */
  steps?: { status: TaskStatus; at: Date }[];
  /** How many of its checklist lines are ticked off, from the top. */
  ticked?: number;
}

/**
 * Makes a task with the same code the API uses, so every rule applies, then moves its dates into
 * the past. The app always stamps "now", so without this every task would look as if it had been
 * made a moment ago, and the dashboard would have no history to show.
 */
function addTask(input: TaskCreate, history: History) {
  const steps = history.steps ?? [];
  const task = createTask(db, input);
  for (const step of steps) updateTask(db, task.id, { status: step.status });

  const created = history.created.toISOString();
  const changes = steps.map((step) => step.at.toISOString());
  const lastChange = changes.at(-1) ?? created;
  const started = steps.find((step) => step.status === "in_progress");
  const final = steps.at(-1);
  const ended = final && (final.status === "done" || final.status === "cancelled");

  db.update(tasks)
    .set({
      createdAt: created,
      updatedAt: lastChange,
      statusChangedAt: lastChange,
      startedAt: started ? started.at.toISOString() : null,
      endedAt: ended ? lastChange : null,
    })
    .where(eq(tasks.id, task.id))
    .run();

  // The task's history: "created", then one entry per status change, in the order they happened.
  const events = db
    .select({ id: taskEvents.id })
    .from(taskEvents)
    .where(eq(taskEvents.taskId, task.id))
    .orderBy(asc(taskEvents.id))
    .all();
  [created, ...changes].forEach((at, index) => {
    const event = events[index];
    if (event)
      db.update(taskEvents).set({ createdAt: at }).where(eq(taskEvents.id, event.id)).run();
  });

  // Checklist lines were written with the task; the first few were ticked off along the way.
  const halfway = new Date((Date.parse(created) + Date.parse(lastChange)) / 2).toISOString();
  const lines = db
    .select({ id: checklistItems.id })
    .from(checklistItems)
    .where(eq(checklistItems.taskId, task.id))
    .orderBy(asc(checklistItems.position))
    .all();
  lines.forEach((line, index) => {
    const done = index < (history.ticked ?? 0);
    db.update(checklistItems)
      .set({ createdAt: created, updatedAt: created, done, doneAt: done ? halfway : null })
      .where(eq(checklistItems.id, line.id))
      .run();
  });

  return task;
}

// ---------------------------------------------------------------------------
// Tags, clients and projects
// ---------------------------------------------------------------------------

const tagColors: [string, Color][] = [
  ["Maintenance", "gray"],
  ["SEO", "green"],
  ["Bug", "red"],
  ["Waiting for content", "yellow"],
  ["Invoice", "cyan"],
  ["Learning", "violet"],
];
for (const [name, color] of tagColors) createTag(db, { name, color });

const group = Object.fromEntries(
  listGroups(db, { includeDeleted: false }).map((g) => [g.name, g.id]),
) as Record<"Netivo" | "My clients" | "Internal", number>;

const netivo = createClient(db, {
  name: "Netivo",
  groupId: group.Netivo,
  domain: "netivo.pl",
  guidelines:
    "Internal Netivo work.\n\n- Log time in the CRM at the end of each day.\n- Ask in the team chat before changing anything shared.",
});
const bakery = createClient(db, {
  name: "Piekarnia Kowalski",
  groupId: group.Netivo,
  domain: "piekarnia-kowalski.pl",
  guidelines:
    "## How to work with them\n\n- Contact: **Anna**, prefers email.\n- Changes go live only after her OK.\n- Never touch the shop on Fridays: weekend orders come in.",
  passportFields: [
    { label: "Hosting", value: "OVH, shared plan" },
    { label: "CMS", value: "WordPress 6" },
    { label: "Passwords", value: "1Password, vault Netivo" },
  ],
});
const lawFirm = createClient(db, {
  name: "Kancelaria Nowak & Wiśniewski",
  groupId: group.Netivo,
  domain: "kancelaria-nw.pl",
  guidelines: "Formal tone in every email. Mr Nowak approves changes in writing.",
  passportFields: [
    { label: "Hosting", value: "home.pl" },
    { label: "CMS", value: "WordPress 6" },
  ],
});
const hotel = createClient(db, {
  name: "Hotel Pod Lipami",
  groupId: group.Netivo,
  domain: "hotelpodlipami.pl",
  passportFields: [{ label: "Booking engine", value: "Profitroom" }],
});
const garage = createClient(db, {
  name: "AutoSerwis Marek",
  groupId: group.Netivo,
  domain: "autoserwis-marek.pl",
});
const lumen = createClient(db, {
  name: "Studio Lumen",
  groupId: group["My clients"],
  domain: "studiolumen.pl",
  guidelines: "Photographer. Quick questions on WhatsApp, invoices by email.",
  passportFields: [{ label: "Hosting", value: "Cyber Folks" }],
});
const physio = createClient(db, {
  name: "Fizjoterapia Ruch",
  groupId: group["My clients"],
  domain: "fizjoruch.pl",
});
const garden = createClient(db, {
  name: "Zielony Ogród",
  groupId: group["My clients"],
  domain: "zielonyogrod.pl",
});
const school = createClient(db, {
  name: "Szkoła Językowa Lingua",
  groupId: group["My clients"],
  domain: "lingua-szkola.pl",
});
const me = createClient(db, { name: "Me", groupId: group.Internal });
const oldClient = createClient(db, { name: "Old Agency Client", groupId: group["My clients"] });

const optimization = createProject(db, {
  clientId: netivo.id,
  name: "Website optimization",
  guidelines: "Follow the optimization guidelines. Measure with PageSpeed before and after.",
});
const backups = createProject(db, { clientId: netivo.id, name: "Backups" });
const agencySite = createProject(db, { clientId: netivo.id, name: "Agency website" });
const bakeryShop = createProject(db, {
  clientId: bakery.id,
  name: "Online shop",
  domain: "sklep.piekarnia-kowalski.pl",
  passportFields: [{ label: "Platform", value: "WooCommerce" }],
});
const booking = createProject(db, { clientId: hotel.id, name: "Booking widget" });
const lumenSite = createProject(db, { clientId: lumen.id, name: "Main site" });
const lumenShop = createProject(db, {
  clientId: lumen.id,
  name: "Shop",
  domain: "sklep.studiolumen.pl",
  passportFields: [{ label: "Platform", value: "WooCommerce" }],
});
const workHub = createProject(db, {
  clientId: me.id,
  name: "Personal Work Hub",
  domain: "github.com/mikolajstan/PersonalWorkHub",
});
const portfolio = createProject(db, { clientId: me.id, name: "Portfolio site" });

// ---------------------------------------------------------------------------
// Open tasks: due today, overdue, coming up, with alerts, checklists and subtasks
// ---------------------------------------------------------------------------

const crm = (id: number) => ({
  externalId: `CRM-${id}`,
  externalUrl: `https://crm.example.com/tasks/${id}`,
});

addTask(
  {
    title: "Update plugins on piekarnia-kowalski.pl",
    projectId: bakeryShop.id,
    priority: "high",
    dueDate: dateFromToday(0),
    tags: ["Maintenance"],
    notes:
      "Anna asked for this after the **security email** from the hosting.\n\n- Check the shop after updating\n- Orders must keep working",
    checklist: [
      "Back up the database",
      "Update plugins on staging",
      "Check the order form",
      "Update plugins on the live site",
    ],
    ...crm(4821),
  },
  { created: daysAgo(3), steps: [{ status: "in_progress", at: daysAgo(0.2) }], ticked: 2 },
);
// Its alert time passed a few minutes ago, so it pops up as soon as the app opens.
addTask(
  {
    title: "Call Anna about the delivery zones",
    clientId: bakery.id,
    priority: "medium",
    dueDate: dateFromToday(0),
    remindAt: minutesFromNow(-5).toISOString(),
  },
  { created: daysAgo(1) },
);
addTask(
  {
    title: "Add the Christmas menu to the shop",
    projectId: bakeryShop.id,
    priority: "medium",
    dueDate: dateFromToday(4),
    tags: ["Waiting for content"],
    notes: "Waiting for the menu and the photos from Anna.",
    ...crm(4830),
  },
  {
    created: daysAgo(6),
    steps: [
      { status: "in_progress", at: daysAgo(5) },
      { status: "waiting", at: daysAgo(3) },
    ],
  },
);
// This one's alert comes three minutes after the demo starts, to see one arrive.
addTask(
  {
    title: "Check last night's backup report",
    projectId: backups.id,
    priority: "low",
    dueDate: dateFromToday(0),
    tags: ["Maintenance"],
    remindAt: minutesFromNow(3).toISOString(),
  },
  { created: daysAgo(0.3) },
);
const guideline = addTask(
  {
    title: "Write the image optimization guideline",
    projectId: optimization.id,
    priority: "medium",
    tags: ["SEO"],
    notes:
      "A page in the optimization guidelines about images:\n\n1. Which format to use\n2. Sizes for each breakpoint\n3. Lazy loading",
    ...crm(4790),
  },
  { created: daysAgo(9), steps: [{ status: "in_progress", at: daysAgo(2) }] },
);
addTask(
  { title: "Compare WebP and AVIF sizes", parentId: guideline.id },
  {
    created: daysAgo(9),
    steps: [
      { status: "in_progress", at: daysAgo(2) },
      { status: "done", at: daysAgo(1) },
    ],
  },
);
addTask(
  { title: "Write the lazy-loading section", parentId: guideline.id, dueDate: dateFromToday(3) },
  { created: daysAgo(9) },
);
addTask(
  { title: "Plan the case studies page", projectId: agencySite.id },
  { created: daysAgo(12) },
);
addTask(
  {
    title: "Fix the contact form spam",
    clientId: lawFirm.id,
    priority: "high",
    dueDate: dateFromToday(-2),
    tags: ["Bug"],
    notes: "About 30 spam messages a day. Try a honeypot field before adding a captcha.",
    ...crm(4812),
  },
  { created: daysAgo(5) },
);
addTask(
  { title: "Translate the team page to English", clientId: lawFirm.id, priority: "low" },
  { created: daysAgo(15) },
);
addTask(
  {
    title: "Replace the room photos in the gallery",
    clientId: hotel.id,
    priority: "medium",
    dueDate: dateFromToday(6),
  },
  { created: daysAgo(4) },
);
addTask(
  {
    title: "Renew the SSL certificate",
    clientId: garage.id,
    priority: "high",
    dueDate: dateFromToday(-1),
    tags: ["Maintenance"],
  },
  { created: daysAgo(8) },
);
addTask(
  {
    title: "Send the quote for the new shop",
    projectId: lumenShop.id,
    priority: "medium",
    dueDate: dateFromToday(1),
  },
  {
    created: daysAgo(4),
    steps: [
      { status: "in_progress", at: daysAgo(3) },
      { status: "waiting", at: daysAgo(2) },
    ],
  },
);
addTask(
  {
    title: "Speed up the portfolio gallery",
    projectId: lumenSite.id,
    priority: "medium",
    tags: ["SEO"],
    checklist: [
      "Measure with PageSpeed",
      "Convert photos to WebP",
      "Lazy-load photos below the fold",
      "Measure again",
    ],
  },
  { created: daysAgo(6), steps: [{ status: "in_progress", at: daysAgo(1) }], ticked: 1 },
);
addTask(
  {
    title: "Send the invoice for November",
    clientId: lumen.id,
    priority: "high",
    dueDate: dateFromToday(2),
    tags: ["Invoice"],
  },
  { created: daysAgo(2) },
);
addTask(
  {
    title: "Add online booking to the contact page",
    clientId: physio.id,
    priority: "medium",
    dueDate: dateFromToday(9),
  },
  { created: daysAgo(7) },
);
addTask(
  {
    title: "Update the opening hours for the holidays",
    clientId: physio.id,
    priority: "low",
    dueDate: dateFromToday(5),
  },
  { created: daysAgo(2) },
);
addTask(
  { title: "Prepare the spring offer landing page", clientId: garden.id },
  { created: daysAgo(10) },
);
addTask(
  {
    title: "Set up Google Analytics events for sign-ups",
    clientId: school.id,
    priority: "medium",
    tags: ["SEO"],
  },
  { created: daysAgo(11) },
);
addTask(
  {
    title: "Review step 3 of the Work Hub",
    projectId: workHub.id,
    priority: "medium",
    dueDate: dateFromToday(0),
    tags: ["Learning"],
  },
  { created: daysAgo(0.1) },
);
addTask(
  { title: "Learn how TanStack Query caches data", projectId: workHub.id, tags: ["Learning"] },
  { created: daysAgo(14) },
);
addTask(
  {
    title: "Renew my portfolio domain",
    projectId: portfolio.id,
    dueDate: dateFromToday(10),
    remindAt: tomorrowAtNine().toISOString(),
  },
  { created: daysAgo(3) },
);
addTask({ title: "Buy a new keyboard", priority: "low" }, { created: daysAgo(6) });
addTask({ title: "Book the dentist", dueDate: dateFromToday(3) }, { created: daysAgo(1) });
// The last task for a client that's gone (it's marked as deleted at the end).
addTask(
  { title: "Hand over the hosting passwords", clientId: oldClient.id },
  { created: daysAgo(90), steps: [{ status: "done", at: daysAgo(75) }] },
);

// Stuck: in progress or waiting, with no status change for more than 14 days.
const stuck: [string, Partial<TaskCreate>, TaskStatus, number][] = [
  ["Migrate the newsletter to the new provider", { clientId: lumen.id }, "in_progress", 58],
  ["Wait for Anna's photos for the menu page", { projectId: bakeryShop.id }, "waiting", 41],
  ["Set up uptime monitoring for all sites", { projectId: backups.id }, "in_progress", 33],
  ["Translate the price list to English", { clientId: school.id }, "waiting", 24],
  ["Fix the booking widget on mobile", { projectId: booking.id, tags: ["Bug"] }, "in_progress", 19],
];
for (const [title, where, status, days] of stuck) {
  const steps: History["steps"] =
    status === "waiting"
      ? [
          { status: "in_progress", at: daysAgo(days + 2) },
          { status: "waiting", at: daysAgo(days) },
        ]
      : [{ status: "in_progress", at: daysAgo(days) }];
  addTask({ title, ...where }, { created: daysAgo(days + 4), steps });
}

// ---------------------------------------------------------------------------
// Half a year of finished tasks, for the dashboard's charts
// ---------------------------------------------------------------------------

const finishedTitles = [
  "Update plugins",
  "Fix the mobile menu",
  "Add the new price list",
  "Check the monthly backups",
  "Speed up the home page",
  "Replace the hero photo",
  "Set up analytics events",
  "Write the cookie banner text",
  "Move DNS to Cloudflare",
  "Add a team member page",
  "Renew the SSL certificate",
  "Prepare the monthly report",
  "Compress the images",
  "Fix the contact form",
  "Update the privacy policy",
  "Fix broken links",
  "Publish a blog post",
  "Set up redirects after the redesign",
];
// Where finished work came from: Netivo clients most often, then my own clients, then my own
// things, and a few tasks without a client.
const sources = [
  netivo,
  netivo,
  bakery,
  bakery,
  lawFirm,
  hotel,
  garage,
  lumen,
  lumen,
  physio,
  garden,
  school,
  me,
  me,
  null,
];

for (let week = 0; week < 26; week++) {
  const count = 2 + Math.floor(random() * 7);
  for (let n = 0; n < count; n++) {
    const client = week > 8 && random() < 0.05 ? oldClient : pick(sources);
    const ended = daysAgo(week * 7 + random() * 7);
    // Most tasks take a few hours to a few days; some take a week or two; a few take a month.
    const roll = random();
    const took =
      roll < 0.7 ? 0.1 + random() * 4 : roll < 0.95 ? 4 + random() * 10 : 14 + random() * 30;
    const wentThroughInProgress = random() < 0.8;
    const cancelled = random() < 0.08;
    const steps: History["steps"] = [
      ...(wentThroughInProgress
        ? [{ status: "in_progress" as const, at: new Date(ended.getTime() - took * DAY) }]
        : []),
      { status: cancelled ? "cancelled" : "done", at: ended },
    ];
    addTask(
      { title: pick(finishedTitles), clientId: client?.id ?? null },
      { created: new Date(ended.getTime() - (took + random() * 3) * DAY), steps },
    );
  }
}

// A client that's gone: marked as deleted, so it only shows with "Show deleted". Its tasks and
// their history stay.
setClientDeleted(db, oldClient.id, true);

const total = listTasks(db, { view: "all", includeSubtasks: "true", limit: 1 }).total;
sqlite.close();

// ---------------------------------------------------------------------------
// Start the app on the demo database
// ---------------------------------------------------------------------------

console.log(`\nDemo data is ready in ${DEMO_DB}: ${total} tasks for 11 clients.`);
console.log("Starting the app on it. Open http://localhost:5310, and stop it with Ctrl+C.\n");

// The same as `npm run dev`, with DATABASE_PATH pointing at the demo file. The setting from the
// environment wins over a DATABASE_PATH line in .env, so your .env can stay as it is.
const app = spawn("npm run dev", {
  cwd: ROOT_DIR,
  shell: true,
  stdio: "inherit",
  env: { ...process.env, DATABASE_PATH: DEMO_DB },
});
// Ctrl+C reaches the app too, and it shuts down by itself. Wait for that before finishing.
process.on("SIGINT", () => {});
app.on("exit", (code) => process.exit(code ?? 0));
