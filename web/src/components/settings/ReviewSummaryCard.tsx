import { REVIEW_SUMMARY_PROMPT_MAX } from "@workhub/shared";
import { AppTextCard } from "./AppTextCard";

/**
 * What the Review page's "Summarize with agent" asks the agent to write. It is sent every time,
 * with the range's time entries and notes under it.
 */
export function ReviewSummaryCard() {
  return (
    <AppTextCard
      setting="reviewSummaryPrompt"
      title="Review summary request"
      maxLength={REVIEW_SUMMARY_PROMPT_MAX}
      testId="review-summary-card"
    >
      What &ldquo;Summarize with agent&rdquo; on the Review page asks the agent to write: how to
      group the tasks, what to put in, the language and the format. The range, its tasks, their time
      entries and notes are added under this text every time, so don&apos;t paste them in.
    </AppTextCard>
  );
}
