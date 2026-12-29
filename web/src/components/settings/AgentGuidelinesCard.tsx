import { Code } from "@mantine/core";
import { AGENT_GUIDELINES_MAX } from "@workhub/shared";
import { AppTextCard } from "./AppTextCard";

/**
 * How agents (claude) work on a task, for every client: the work-hub-task skill in the repository
 * loads these from the API. A client's or project's guidelines override them.
 */
export function AgentGuidelinesCard() {
  return (
    <AppTextCard
      setting="agentGuidelines"
      title="Agent guidelines"
      maxLength={AGENT_GUIDELINES_MAX}
      markdown
    >
      How claude works on a task, for every client: what to read first, git, branches, delivery,
      notes and statuses. The <Code>work-hub-task</Code> skill loads them before a task. A
      client&apos;s or project&apos;s guidelines override them, and a project&apos;s override its
      client&apos;s.
    </AppTextCard>
  );
}
