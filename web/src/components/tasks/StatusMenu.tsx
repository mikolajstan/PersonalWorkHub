import { Badge, ColorSwatch, Menu } from "@mantine/core";
import { IconChevronDown } from "@tabler/icons-react";
import type { TaskStatus } from "@workhub/shared";
import { useStatuses } from "../../api/taskStatuses";
import { colorCss } from "../../lib/colors";

/** The task's status as a badge; clicking it offers the other statuses, as Settings lists them. */
export function StatusMenu({
  status,
  onChange,
  large = false,
}: {
  status: TaskStatus;
  onChange: (status: TaskStatus) => void;
  /** As tall as the buttons beside it, in the task panel. */
  large?: boolean;
}) {
  const statuses = useStatuses();
  return (
    <Menu position="bottom-end" withinPortal>
      <Menu.Target>
        <Badge
          component="button"
          type="button"
          data-shortcut="status"
          color={statuses.color(status)}
          variant="light"
          rightSection={<IconChevronDown size={12} />}
          style={{ cursor: "pointer" }}
          h={large ? 30 : undefined}
        >
          {statuses.label(status)}
        </Badge>
      </Menu.Target>
      <Menu.Dropdown>
        {statuses.active.map((option) => (
          <Menu.Item
            key={option.key}
            disabled={option.key === status}
            leftSection={<ColorSwatch color={colorCss(option.color)} size={10} />}
            onClick={() => onChange(option.key)}
          >
            {option.label}
          </Menu.Item>
        ))}
      </Menu.Dropdown>
    </Menu>
  );
}
