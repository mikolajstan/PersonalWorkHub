import { Switch } from "@mantine/core";
import { IconRobot } from "@tabler/icons-react";

/**
 * The "An agent can do this" switch, in the task panel and the New task panel. Agents (through
 * the API) only pick up tasks marked like this, and a subtask needs its own mark.
 */
export function AgentField({
  checked,
  isSubtask,
  onChange,
}: {
  checked: boolean;
  isSubtask: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <Switch
      label={
        <>
          <IconRobot size={14} style={{ verticalAlign: -2, marginRight: 4 }} />
          An agent can do this
        </>
      }
      description={
        isSubtask
          ? "An AI agent working through the API may pick up this subtask."
          : "An AI agent working through the API may pick up this task. Its subtasks need their own mark."
      }
      checked={checked}
      onChange={(event) => onChange(event.currentTarget.checked)}
    />
  );
}
