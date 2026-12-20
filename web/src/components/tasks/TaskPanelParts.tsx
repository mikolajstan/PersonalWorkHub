import { Anchor, Divider, Group, Text, UnstyledButton } from "@mantine/core";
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
import type { MouseEvent, ReactNode } from "react";
import { Link } from "react-router";
import { alertLabel, dueLabel, PRIORITY_COLORS } from "../../lib/format";
import classes from "./TaskPanelParts.module.css";

/**
 * What the folded Details section shows under its title, standing for its eight fields (client,
 * project, priority, due date, alert, tags, CRM link and the agent switch): the client and project
 * in bold, as links to their pages, then what else is set, each part set apart by a thin line, and
 * the priority at the right edge. Clicking anywhere but a link opens the section.
 */
export function DetailsSummary({ task, onOpen }: { task: TaskDetail; onOpen: () => void }) {
  const parts: ReactNode[] = [];
  if (task.dueDate) {
    const due = dueLabel(task.dueDate);
    parts.push(
      <Group key="due" gap={4} wrap="nowrap">
        <IconCalendar size={14} />
        <Text size="sm" c={due.color === "gray" ? undefined : due.color}>
          {due.label}
        </Text>
      </Group>,
    );
  }
  if (task.remindAt) {
    parts.push(
      <Group key="alert" gap={4} wrap="nowrap">
        <IconBell size={14} />
        <Text size="sm">{alertLabel(task.remindAt)}</Text>
      </Group>,
    );
  }
  if (task.tags.length > 0) {
    parts.push(
      <Group key="tags" gap={4} wrap="nowrap">
        <IconTag size={14} />
        <Text size="sm">{task.tags.map((tag) => tag.name).join(", ")}</Text>
      </Group>,
    );
  }
  if (task.externalUrl) {
    parts.push(
      <Anchor
        key="link"
        href={task.externalUrl}
        target="_blank"
        rel="noreferrer"
        size="sm"
        onClick={(event) => event.stopPropagation()}
      >
        <Group gap={4} wrap="nowrap">
          <IconLink size={14} />
          CRM
        </Group>
      </Anchor>,
    );
  }
  if (task.agentAllowed) {
    parts.push(
      <Group key="agent" gap={4} wrap="nowrap">
        <IconRobot size={14} />
        <Text size="sm">Agent</Text>
      </Group>,
    );
  }

  const stop = (event: MouseEvent) => event.stopPropagation();
  return (
    <div className={classes.summary} onClick={onOpen} title="Click to show and change the details">
      <Group justify="space-between" wrap="nowrap" align="flex-start" gap="sm">
        <Group gap={0} wrap="wrap" c="dimmed" style={{ minWidth: 0 }}>
          <Group gap={4} wrap="nowrap" className={classes.part}>
            {task.clientId ? (
              <Anchor
                component={Link}
                to={`/clients/${task.clientId}`}
                size="sm"
                fw={700}
                c="var(--mantine-color-text)"
                onClick={stop}
              >
                {task.clientName}
              </Anchor>
            ) : (
              <Text size="sm" fw={600}>
                No client
              </Text>
            )}
            {task.projectId && (
              <>
                <Text size="sm">·</Text>
                <Anchor
                  component={Link}
                  to={`/projects/${task.projectId}`}
                  size="sm"
                  fw={600}
                  c="var(--mantine-color-text)"
                  onClick={stop}
                >
                  {task.projectName}
                </Anchor>
              </>
            )}
          </Group>
          {parts.map((part, index) => (
            <Group key={index} gap={0} wrap="nowrap" className={classes.part}>
              <Divider orientation="vertical" mx="sm" className={classes.divider} />
              {part}
            </Group>
          ))}
        </Group>
        <Group gap={4} wrap="nowrap" style={{ flexShrink: 0 }}>
          <IconFlag
            size={14}
            color={
              task.priority === "none"
                ? "var(--mantine-color-dimmed)"
                : `var(--mantine-color-${PRIORITY_COLORS[task.priority]}-filled)`
            }
          />
          <Text size="sm" fw={600} c={task.priority === "none" ? "dimmed" : undefined}>
            {task.priority === "none" ? "No priority" : TASK_PRIORITY_LABELS[task.priority]}
          </Text>
        </Group>
      </Group>
    </div>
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
