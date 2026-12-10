import {
  Alert,
  ColorSwatch,
  Group,
  Paper,
  Skeleton,
  Stack,
  Text,
  UnstyledButton,
} from "@mantine/core";
import { useLocalStorage } from "@mantine/hooks";
import { IconChevronRight } from "@tabler/icons-react";
import {
  groupTasks,
  type Color,
  type Task,
  type TaskGrouping,
  type TaskListQuery,
  type TaskSection,
} from "@workhub/shared";
import { useGroups } from "../../api/groups";
import { useTasks } from "../../api/tasks";
import { colorCss } from "../../lib/colors";
import { useStatuses } from "../../api/taskStatuses";
import { PRIORITY_COLORS, todayDate } from "../../lib/format";
import classes from "./TaskList.module.css";
import { TaskRow } from "./TaskRow";

interface TaskListProps {
  query: TaskListQuery;
  /** Split the list into sections, each under a header that can be folded away. */
  groupBy?: TaskGrouping;
  hideClient?: boolean;
  hideProject?: boolean;
  emptyText?: string;
}

/** Loads tasks matching `query` from the API and shows them as rows, in sections if asked. */
export function TaskList({
  query,
  groupBy = "none",
  hideClient,
  hideProject,
  emptyText = "No tasks here.",
}: TaskListProps) {
  const tasks = useTasks(query);
  const groups = useGroups();
  const statuses = useStatuses();
  // Folded sections are remembered in this browser, e.g. "priority:none" or "client:12".
  const [folded, setFolded] = useLocalStorage<string[]>({
    key: "workhub.tasks.foldedSections",
    defaultValue: [],
  });

  if (tasks.isPending) {
    return (
      <Stack gap="xs">
        {[1, 2, 3].map((n) => (
          <Skeleton key={n} h={64} radius="md" />
        ))}
      </Stack>
    );
  }
  if (tasks.isError) {
    return (
      <Alert color="red" title="Couldn't load tasks">
        {tasks.error.message}
      </Alert>
    );
  }
  if (tasks.data.items.length === 0) {
    return (
      <Text c="dimmed" size="sm" py="md">
        {emptyText}
      </Text>
    );
  }

  const groupColors = new Map((groups.data ?? []).map((group) => [group.id, group.color]));
  const sections = groupTasks(tasks.data.items, groupBy, {
    today: todayDate(),
    groupOrder: (groups.data ?? []).map((group) => group.id),
    statuses: statuses.all,
  });
  const toggle = (key: string) =>
    setFolded((current) =>
      current.includes(key) ? current.filter((k) => k !== key) : [...current, key],
    );

  return (
    <Stack gap="md" style={{ opacity: tasks.isPlaceholderData ? 0.6 : 1 }}>
      {sections.map((section) => {
        const open = groupBy === "none" || !folded.includes(section.key);
        return (
          <Stack key={section.key} gap={6}>
            {groupBy !== "none" && (
              <SectionHeader
                section={section}
                open={open}
                onToggle={() => toggle(section.key)}
                dot={sectionColor(section, groupColors, statuses.color)}
              />
            )}
            {open && (
              <Paper withBorder radius="md" className={classes.rows} style={{ overflow: "hidden" }}>
                {section.tasks.map((task) => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    hideClient={hideClient}
                    hideProject={hideProject}
                    groupColor={task.groupId === null ? undefined : groupColors.get(task.groupId)}
                  />
                ))}
              </Paper>
            )}
          </Stack>
        );
      })}
      {tasks.data.total > tasks.data.items.length && (
        <Text size="xs" c="dimmed">
          Showing {tasks.data.items.length} of {tasks.data.total}.
        </Text>
      )}
    </Stack>
  );
}

/** The colour a section's header shows as a dot: its priority, status or client's group. */
function sectionColor(
  section: TaskSection<Task>,
  groupColors: Map<number, Color>,
  statusColor: (key: string) => Color,
) {
  if (section.priority) return `var(--mantine-color-${PRIORITY_COLORS[section.priority]}-filled)`;
  if (section.status) return colorCss(statusColor(section.status));
  const groupColor = section.groupId ? groupColors.get(section.groupId) : undefined;
  return groupColor ? colorCss(groupColor) : null;
}

function SectionHeader({
  section,
  open,
  onToggle,
  dot,
}: {
  section: TaskSection<Task>;
  open: boolean;
  onToggle: () => void;
  dot: string | null;
}) {
  return (
    <UnstyledButton onClick={onToggle} aria-expanded={open} style={{ alignSelf: "flex-start" }}>
      <Group gap={8} wrap="nowrap" py={2}>
        <IconChevronRight size={14} className={classes.chevron} data-open={open || undefined} />
        {dot && <ColorSwatch color={dot} size={10} withShadow={false} />}
        <Text fw={700} size="sm" c={section.late ? "red" : undefined}>
          {section.label}
        </Text>
        <Text size="sm" c="dimmed">
          {section.tasks.length}
        </Text>
      </Group>
    </UnstyledButton>
  );
}
