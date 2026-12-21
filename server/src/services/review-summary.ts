import { formatDuration, type Review, type ReviewQuery, type ReviewSummary } from "@workhub/shared";
import { HttpError } from "../http/errors";
import type { RunAgent } from "../lib/agent";
import type { DbOrTx } from "../db";
import { badRequest } from "./errors";
import { getReview } from "./review";

// "Summarize with agent" on the review: the range's time entries and notes go to a small model
// (haiku) with a fixed request, and what comes back is shown, not saved. Nothing here is for the
// agent to act on: it gets no tools and no access to the API (lib/agent.ts).

/** The request. It's the same every time; only the data under it changes. */
const INSTRUCTIONS = `You are writing the review of a freelance developer's work, from their time tracker.
Below are the tasks they worked on, each with its time entries (what was done, when, for how long) and the notes written on the task.

Write a short summary of the work:
- Group the tasks that belong together (the same client, project or theme) under one heading each, in the order of the biggest group first. Put the time tracked on the group in brackets after the heading.
- Under each heading write 2 to 5 short bullet points saying what was done, taken from the time entries and the notes. Don't copy long passages.
- Always name a task by its title, with its number in brackets after it: "Author protection (#146) is in progress". Never write a task number on its own: the reader can't tell what #146 is. When a title is short or unclear, add in a few words what the task is about, from the notes.
- Say what was finished or cancelled, and what is waiting or blocked, only where the data says so.
- Use only what is in the data. Don't guess and don't add advice.
- Write in English, in Markdown, with "##" headings. Start with the first heading and stop after the last group: no introduction, no closing remarks, no questions.`;

/** What goes to the agent at most, in characters. Notes are cut shorter to stay under it. */
const MAX_PROMPT_CHARS = 150_000;
/** How long a note's text may be, tried in this order until everything fits. */
const NOTE_LIMITS = [2000, 800, 300, 100];

/** "Fri 18 Dec" in a time zone. */
const dayLabel = (moment: string, timeZone: string) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(new Date(moment));

/** "18:32" in a time zone. */
const clock = (moment: string, timeZone: string) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(moment));

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();
const cut = (text: string, limit: number) =>
  text.length <= limit ? text : `${text.slice(0, limit).trimEnd()} […]`;

function describeTask(task: Review["tasks"][number], timeZone: string, noteLimit: number): string {
  const where = [task.clientName, task.projectName].filter(Boolean).join(" · ");
  const status = task.endedAt
    ? `${task.statusLabel} on ${dayLabel(task.endedAt, timeZone)}`
    : task.statusLabel;
  const lines = [
    `### #${task.id} ${task.title}`,
    [where, status, task.parentId ? `subtask of #${task.parentId}` : null]
      .filter(Boolean)
      .join(" · ") +
      (task.trackedSeconds > 0 ? ` · ${formatDuration(task.trackedSeconds)} tracked` : ""),
  ];
  if (task.entries.length > 0) {
    lines.push("Time entries, latest first:");
    for (const entry of task.entries) {
      const end = entry.endedAt ? clock(entry.endedAt, timeZone) : "now";
      lines.push(
        `- ${dayLabel(entry.startedAt, timeZone)} ${clock(entry.startedAt, timeZone)}–${end} (${formatDuration(entry.seconds)}): ${entry.note ? oneLine(entry.note) : "no note"}`,
      );
    }
  }
  if (task.notes.length > 0 && noteLimit > 0) {
    lines.push("Notes written, latest first:");
    for (const note of task.notes) {
      lines.push(
        `- ${dayLabel(note.createdAt, timeZone)} ${clock(note.createdAt, timeZone)}, "${oneLine(note.label)}": ${cut(oneLine(note.body), noteLimit)}`,
      );
    }
  }
  return lines.join("\n");
}

/** The whole request for the agent: what to write, then the data, from the review of the range. */
export function buildSummaryPrompt(review: Review): {
  prompt: string;
  entries: number;
  notes: number;
} {
  const { timeZone } = review;
  const range =
    review.from === review.to ? `on ${review.from}` : `from ${review.from} to ${review.to}`;
  const planned = review.otherTasks.filter(
    (task) => task.notes.length === 0 && task.endedAt === null,
  );
  const others = review.otherTasks.filter((task) => !planned.includes(task));

  let prompt = "";
  for (const limit of NOTE_LIMITS) {
    const parts = [
      `${INSTRUCTIONS}\n\nThe range: ${range}. Time zone: ${timeZone}. Total tracked: ${formatDuration(review.totals.trackedSeconds)}.`,
      "## Tasks with time tracked",
      review.tasks.length > 0
        ? review.tasks.map((task) => describeTask(task, timeZone, limit)).join("\n\n")
        : "None.",
    ];
    if (others.length > 0) {
      parts.push(
        "## Other tasks: notes written, finished or cancelled in the range, no time tracked",
        others.map((task) => describeTask(task, timeZone, limit)).join("\n\n"),
      );
    }
    if (planned.length > 0) {
      parts.push(
        "## Planned on My day, nothing else recorded",
        planned.map((task) => `- #${task.id} ${task.title}`).join("\n"),
      );
    }
    prompt = parts.join("\n\n");
    if (prompt.length <= MAX_PROMPT_CHARS) break;
  }
  const notes = [...review.tasks, ...others].reduce((sum, task) => sum + task.notes.length, 0);
  return { prompt, entries: review.totals.entries, notes };
}

/** Asks the agent for a summary of the range. */
export async function summarizeReview(
  db: DbOrTx,
  query: ReviewQuery,
  run: RunAgent,
  model: string,
  now = new Date(),
): Promise<ReviewSummary> {
  const review = getReview(db, query, now);
  const { prompt, entries, notes } = buildSummaryPrompt(review);
  if (entries === 0 && notes === 0 && review.otherTasks.length === 0) {
    badRequest(
      "nothing_to_summarize",
      "No time was tracked and no note was written in this range, so there is nothing to summarize.",
    );
  }
  const summary = (await run(prompt)).trim();
  if (!summary) throw new HttpError(502, "summary_empty", "The agent answered with nothing.");
  return {
    from: review.from,
    to: review.to,
    model,
    summary,
    entries,
    notes,
    createdAt: new Date().toISOString(),
  };
}
