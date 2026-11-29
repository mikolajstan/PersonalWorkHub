import { IconChartBar } from "@tabler/icons-react";
import { ComingSoon } from "../components/ComingSoon";

export function DashboardPage() {
  return (
    <ComingSoon
      title="Dashboard"
      step="step 3"
      icon={<IconChartBar />}
      features={[
        "Tasks finished per week, split by group (Netivo, My clients, Internal)",
        "Open tasks per client",
        "How long tasks take from start to end",
        "Tasks stuck In progress or Waiting for too long",
      ]}
    />
  );
}
