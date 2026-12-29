import { PROJECT_SETUP_PROMPT_MAX } from "@workhub/shared";
import { AppTextCard } from "./AppTextCard";

/** What "Initialize project" on a client's page tells the agent that plans the project. */
export function ProjectSetupCard() {
  return (
    <AppTextCard
      setting="projectSetupPrompt"
      title="Project setup instructions"
      maxLength={PROJECT_SETUP_PROMPT_MAX}
      markdown
      testId="project-setup-card"
    >
      What &ldquo;Initialize project&rdquo; on a client&apos;s page tells the agent: what to ask
      you, how to write its proposal, and how to create the project and its tasks. Each project gets
      a copy, as the starting prompt of its setup task, so a change here counts for the next one.
    </AppTextCard>
  );
}
