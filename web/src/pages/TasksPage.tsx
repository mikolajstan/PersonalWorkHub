import { IconChecklist } from "@tabler/icons-react";
import { ComingSoon } from "../components/ComingSoon";

export function TasksPage() {
  return (
    <ComingSoon
      title="Tasks"
      step="step 2"
      icon={<IconChecklist />}
      features={[
        "Add tasks quickly and assign them to a client and project",
        "Statuses (To do, In progress, Waiting, Done) with automatic created, started and ended times",
        "Priority, due date and an optional alert time",
        "Notes, a checklist and subtasks for each task",
        "Tags, a link to the matching CRM task, filters and search",
      ]}
    />
  );
}
