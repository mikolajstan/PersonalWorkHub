import { Anchor, Button, Divider, Group, Text, UnstyledButton } from "@mantine/core";
import {
  IconBell,
  IconBrandGithub,
  IconBrandGitlab,
  IconCalendar,
  IconChevronRight,
  IconExternalLink,
  IconFlag,
  IconLink,
  IconRobot,
  IconTag,
  IconWorld,
} from "@tabler/icons-react";
import { TASK_PRIORITY_LABELS, type TaskDetail } from "@workhub/shared";
import { Fragment, type MouseEvent, type ReactNode } from "react";
import { Link } from "react-router";
import { useClient, useProject } from "../../api/clients";
import { alertLabel, dueLabel, PRIORITY_COLORS } from "../../lib/format";
import classes from "./TaskPanelParts.module.css";
import { quickLinks } from "./quickLinks";
import { useSectionDrag } from "./sectionDrag";

/**
 * What the folded Details section shows under its title, standing for its eight fields (client,
 * project, priority, due date, alert, tags, CRM link and the agent switch): the client and project
 * in bold, as links to their pages, then what else is set, each part set apart by a thin line, and
 * the priority at the right edge. Clicking anywhere but a link opens the section.
 */
export function DetailsSummary({ task, onOpen }: { task: TaskDetail; onOpen: () => void }) {
  const stop = (event: MouseEvent) => event.stopPropagation();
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
        <Text size="sm">
          {task.tags.map((tag, index) => (
            <Fragment key={tag.id}>
              {index > 0 && ", "}
              {/* Like the client and project: a link that leaves the panel's details alone. */}
              <Anchor
                component={Link}
                to={`/tasks?tagId=${tag.id}`}
                size="sm"
                c="inherit"
                onClick={stop}
              >
                {tag.name}
              </Anchor>
            </Fragment>
          ))}
        </Text>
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
  section,
  title,
  open,
  onToggle,
  summary,
  action,
  folded,
  foldedFlush,
  children,
}: {
  /** Names the section for the shortcuts that fold it (shortcuts/foldKeys.ts). */
  section: string;
  title: string;
  open: boolean;
  onToggle: () => void;
  /** Shown right after the title, folded or not, e.g. the time tracked. */
  summary?: ReactNode;
  /** Shown at the right of the title, e.g. Expand all. */
  action?: ReactNode;
  /** Shown under the title while the section is folded, e.g. a summary of its fields. */
  folded?: ReactNode;
  /** Keeps `folded` at the section's edge rather than indented under the title's text. */
  foldedFlush?: boolean;
  children: ReactNode;
}) {
  // Set for a section that can be moved: its title is what it's dragged by.
  const drag = useSectionDrag();
  return (
    <div data-section={section}>
      <Group justify="space-between" wrap="nowrap" gap="md" mb={open || folded ? "xs" : 0}>
        <Group gap={6} style={{ minWidth: 0 }}>
          <UnstyledButton
            ref={drag?.ref}
            {...drag?.listeners}
            className={drag ? classes.handle : undefined}
            onClick={onToggle}
            aria-expanded={open}
            data-fold-title
          >
            <Group gap={6} wrap="nowrap">
              <IconChevronRight
                size={16}
                className={classes.chevron}
                data-open={open || undefined}
              />
              <Text fw={700} size="md">
                {title}
              </Text>
            </Group>
          </UnstyledButton>
          {summary}
        </Group>
        {open && action}
      </Group>
      {open
        ? children
        : folded && <div className={foldedFlush ? undefined : classes.folded}>{folded}</div>}
    </div>
  );
}

const QUICK_LINK_ICONS = {
  domain: IconWorld,
  github: IconBrandGithub,
  gitlab: IconBrandGitlab,
  web: IconExternalLink,
};

/**
 * A row of small buttons to the task's project and client: their domain, admin panel,
 * repository and so on, from their passports. Shows nothing when there are none.
 */
export function QuickLinks({ task }: { task: TaskDetail }) {
  // The task doesn't carry the passports, so they're read from the client and project (cached,
  // so a second task of the same client doesn't ask again).
  const client = useClient(task.clientId ?? 0, { enabled: task.clientId !== null });
  const project = useProject(task.projectId ?? 0, { enabled: task.projectId !== null });
  const links = quickLinks(
    task.clientId ? client.data : null,
    task.projectId ? project.data : null,
  );
  if (links.length === 0) return null;

  return (
    <Group gap={6} wrap="wrap">
      {links.map((link) => {
        const Icon = QUICK_LINK_ICONS[link.kind];
        return (
          <Button
            key={link.url}
            component="a"
            href={link.url}
            target="_blank"
            rel="noreferrer"
            title={link.url}
            size="compact-xs"
            variant="light"
            leftSection={<Icon size={14} />}
          >
            {link.label}
          </Button>
        );
      })}
    </Group>
  );
}
