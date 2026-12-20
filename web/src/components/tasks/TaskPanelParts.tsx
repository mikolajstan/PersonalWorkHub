import { Group, Text, UnstyledButton } from "@mantine/core";
import {
  IconBell,
  IconCalendar,
  IconChevronRight,
  IconFlag,
  IconLink,
  IconRobot,
  IconTag,
} from "@tabler/icons-react";
import { TASK_PRIORITY_LABELS, type TaskDetail } from "@workhub/shared";
import type { ReactNode } from "react";
import { alertLabel, dueLabel, PRIORITY_COLORS } from "../../lib/format";
import classes from "./TaskPanelParts.module.css";

/**
 * What the folded Details section shows under its title, standing for its eight fields (client,
 * project, priority, due date, alert, tags, CRM link and the agent switch): what's set, at a
 * glance. Clicking it opens the section.
 */
export function DetailsSummary({ task, onOpen }: { task: TaskDetail; onOpen: () => void }) {
  const parts: ReactNode[] = [];
  const where = [task.clientName, task.projectName].filter(Boolean).join(" · ");
  parts.push(
    <Text key="where" size="sm">
      {where || "No client"}
    </Text>,
  );
  if (task.priority !== "none") {
    parts.push(
      <Group key="priority" gap={3} wrap="nowrap">
        <IconFlag
          size={14}
          color={`var(--mantine-color-${PRIORITY_COLORS[task.priority]}-filled)`}
        />
        <Text size="sm">{TASK_PRIORITY_LABELS[task.priority]}</Text>
      </Group>,
    );
  }
  if (task.dueDate) {
    const due = dueLabel(task.dueDate);
    parts.push(
      <Group key="due" gap={3} wrap="nowrap">
        <IconCalendar size={14} />
        <Text size="sm" c={due.color === "gray" ? undefined : due.color}>
          {due.label}
        </Text>
      </Group>,
    );
  }
  if (task.remindAt) {
    parts.push(
      <Group key="alert" gap={3} wrap="nowrap">
        <IconBell size={14} />
        <Text size="sm">{alertLabel(task.remindAt)}</Text>
      </Group>,
    );
  }
  if (task.tags.length > 0) {
    parts.push(
      <Group key="tags" gap={3} wrap="nowrap">
        <IconTag size={14} />
        <Text size="sm">{task.tags.map((tag) => tag.name).join(", ")}</Text>
      </Group>,
    );
  }
  if (task.externalUrl) parts.push(<IconLink key="link" size={14} aria-label="CRM link" />);
  if (task.agentAllowed)
    parts.push(<IconRobot key="agent" size={14} aria-label="An agent can do this" />);

  return (
    <UnstyledButton
      className={classes.summary}
      onClick={onOpen}
      title="Show and change the details"
    >
      <Group gap="sm" wrap="wrap" fz="sm" c="dimmed">
        {parts}
      </Group>
    </UnstyledButton>
  );
}

/** A section of the task panel whose content folds away under its title. */
export function FoldSection({
  title,
  open,
  onToggle,
  action,
  folded,
  children,
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  /** Shown at the right of the title, e.g. Expand all. */
  action?: ReactNode;
  /** Shown under the title while the section is folded, e.g. a summary of its fields. */
  folded?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div>
      <Group justify="space-between" wrap="nowrap" mb={open || folded ? "xs" : 0}>
        <UnstyledButton onClick={onToggle} aria-expanded={open}>
          <Group gap={6} wrap="nowrap">
            <IconChevronRight size={16} className={classes.chevron} data-open={open || undefined} />
            <Text fw={700} size="md">
              {title}
            </Text>
          </Group>
        </UnstyledButton>
        {open && action}
      </Group>
      {open ? children : folded && <div className={classes.folded}>{folded}</div>}
    </div>
  );
}
