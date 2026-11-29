import { Badge, ColorSwatch, Menu } from "@mantine/core";
import { IconChevronDown } from "@tabler/icons-react";
import { TASK_STATUSES, TASK_STATUS_LABELS, type TaskStatus } from "@workhub/shared";
import { STATUS_COLORS } from "../../lib/format";

/** The task's status as a badge; clicking it offers the other statuses. */
export function StatusMenu({
  status,
  onChange,
}: {
  status: TaskStatus;
  onChange: (status: TaskStatus) => void;
}) {
  return (
    <Menu position="bottom-end" withinPortal>
      <Menu.Target>
        <Badge
          component="button"
          type="button"
          color={STATUS_COLORS[status]}
          variant="light"
          rightSection={<IconChevronDown size={12} />}
          style={{ cursor: "pointer" }}
        >
          {TASK_STATUS_LABELS[status]}
        </Badge>
      </Menu.Target>
      <Menu.Dropdown>
        {TASK_STATUSES.map((option) => (
          <Menu.Item
            key={option}
            disabled={option === status}
            leftSection={
              <ColorSwatch
                color={`var(--mantine-color-${STATUS_COLORS[option]}-filled)`}
                size={10}
              />
            }
            onClick={() => onChange(option)}
          >
            {TASK_STATUS_LABELS[option]}
          </Menu.Item>
        ))}
      </Menu.Dropdown>
    </Menu>
  );
}
