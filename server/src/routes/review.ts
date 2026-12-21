import { ReviewQuerySchema, ReviewSchema, ReviewSummarySchema } from "@workhub/shared";
import type { Db } from "../db";
import { defineRoute, type ApiContext } from "../http/route";
import type { RunAgent } from "../lib/agent";
import { getReview } from "../services/review";
import { summarizeReview } from "../services/review-summary";

export function reviewRoutes(
  api: ApiContext,
  { db, run, model }: { db: Db; run: RunAgent; model: string },
): void {
  const tag = "Review";

  defineRoute(
    api,
    {
      method: "get",
      path: "/review",
      tag,
      summary: "Review a range of days",
      description:
        "What was worked on between two days (yesterday when none is given): the tasks with time tracked in the range, the one with the latest entry first, each with its time entries and the notes written in the range, and the tasks that only got notes, were finished or cancelled, or were on My day. An entry belongs to the day it started on, in `timeZone`. Hand this to an agent to summarize a range itself.",
      query: ReviewQuerySchema,
      response: ReviewSchema,
      errors: {
        400: "Invalid range: `to` is before `from` (invalid_range) or it covers more than 366 days (range_too_long).",
      },
    },
    ({ query }) => getReview(db, query),
  );

  defineRoute(
    api,
    {
      method: "post",
      path: "/review/summary",
      tag,
      summary: "Summarize a range with an agent",
      description:
        "Sends the review of the range (its time entries and notes) to a small model, haiku unless SUMMARY_MODEL says otherwise, run through the claude command on this computer with no tools. It groups the tasks and writes a short summary in Markdown. It takes up to a minute or so, and the summary isn't saved. Takes the same range as GET /review.",
      body: ReviewQuerySchema,
      response: ReviewSummarySchema,
      errors: {
        400: "Nothing to summarize (nothing_to_summarize), or an invalid range.",
        409: "A summary is already being written (summary_running).",
        502: "The agent failed or answered with nothing (agent_failed, summary_empty).",
        503: "The claude command was not found (agent_not_found).",
        504: "The agent took too long and was stopped (summary_timeout).",
      },
    },
    ({ body }) => summarizeReview(db, body, run, model),
  );
}
