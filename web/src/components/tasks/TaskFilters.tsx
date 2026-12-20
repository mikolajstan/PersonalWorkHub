import {
  Anchor,
  Button,
  Chip,
  Group,
  MultiSelect,
  Pill,
  Popover,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Text,
} from "@mantine/core";
import { IconFilter } from "@tabler/icons-react";
import { TASK_PRIORITIES, TASK_PRIORITY_LABELS, type TaskPriority } from "@workhub/shared";
import type { ReactNode } from "react";
import { useSearchParams } from "react-router";
import { useClients, useProjects } from "../../api/clients";
import { useGroups } from "../../api/groups";
import { useTags } from "../../api/tags";

/** The filters that take several ids. Their names are the API's, so /tasks?clientId=3 means
 * the same in the app's address and in GET /api/tasks. */
const ID_FILTERS = ["groupId", "clientId", "projectId", "tagId"] as const;
type IdFilter = (typeof ID_FILTERS)[number];

/** Highest first, as people think of them. */
const PRIORITIES_SHOWN: TaskPriority[] = [...TASK_PRIORITIES].reverse();

export type TaskFilterValues = Record<IdFilter, number[]> & {
  priority: TaskPriority[];
  tagMatch: "any" | "all";
};

/**
 * The Tasks page filters, kept in the address (/tasks?clientId=3&clientId=5&priority=high), so a
 * reload, a bookmark or a link keeps them. Changes replace the address instead of adding a step
 * to the browser history, so Back still leaves the page.
 */
export function useTaskFilters() {
  const [params, setParams] = useSearchParams();
  const ids = (key: IdFilter) =>
    params
      .getAll(key)
      .map(Number)
      .filter((id) => Number.isInteger(id) && id > 0);
  const values: TaskFilterValues = {
    groupId: ids("groupId"),
    clientId: ids("clientId"),
    projectId: ids("projectId"),
    tagId: ids("tagId"),
    priority: params
      .getAll("priority")
      .filter((p): p is TaskPriority => (TASK_PRIORITIES as readonly string[]).includes(p)),
    tagMatch: params.get("tagMatch") === "all" ? "all" : "any",
  };
  const count =
    ID_FILTERS.reduce((sum, key) => sum + values[key].length, 0) + values.priority.length;

  /** Sets several filters at once; an empty list removes the filter from the address. */
  const update = (changes: Partial<TaskFilterValues>) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        for (const [key, value] of Object.entries(changes)) {
          next.delete(key);
          if (key === "tagMatch") {
            if (value === "all") next.set(key, "all");
          } else {
            for (const item of value as (string | number)[]) next.append(key, String(item));
          }
        }
        return next;
      },
      { replace: true },
    );
  const clear = () =>
    update({
      groupId: [],
      clientId: [],
      projectId: [],
      tagId: [],
      priority: [],
      tagMatch: "any",
    });

  return { values, count, update, clear };
}

type Filters = ReturnType<typeof useTaskFilters>;

/** The names the pickers and the chips show, from the lists the app already loads. */
function useFilterOptions(clientIds: number[]) {
  const groups = useGroups();
  const clients = useClients();
  const projects = useProjects();
  const tags = useTags();
  const clientNames = new Map((clients.data ?? []).map((c) => [c.id, c.name]));
  const option = (item: { id: number; name: string }) => ({
    value: String(item.id),
    label: item.name,
  });
  return {
    groups: (groups.data ?? []).map(option),
    clients: (clients.data ?? []).map(option),
    // With clients picked, only their projects; otherwise all of them, named with their client.
    projects: (projects.data ?? [])
      .filter((p) => clientIds.length === 0 || clientIds.includes(p.clientId))
      .map((p) => ({
        value: String(p.id),
        label:
          clientIds.length === 1 ? p.name : `${clientNames.get(p.clientId) ?? "?"} · ${p.name}`,
      })),
    tags: (tags.data ?? []).map(option),
    allProjects: projects.data ?? [],
    names: {
      groupId: new Map((groups.data ?? []).map((g) => [g.id, g.name])),
      clientId: clientNames,
      projectId: new Map((projects.data ?? []).map((p) => [p.id, p.name])),
      tagId: new Map((tags.data ?? []).map((t) => [t.id, t.name])),
    },
  };
}

/**
 * The pickers in the pop-up keep still while you pick: a field stays one line high however many
 * values it holds (the chips under the search list them all), and its list always opens below it,
 * instead of jumping above when the task list behind it changes length.
 */
const STEADY_SELECT = {
  comboboxProps: {
    withinPortal: false,
    position: "bottom",
    middlewares: { flip: false, shift: false },
  },
  styles: { pillsList: { flexWrap: "nowrap", overflow: "hidden" } },
  maxDropdownHeight: 220,
} as const;

const toIds = (values: string[]) => values.map(Number);
const toValues = (ids: number[]) => ids.map(String);

/** Every filter, in the pop-up behind the Filters button (or under it on a phone). */
export function TaskFilterPanel({ filters, columns = 2 }: { filters: Filters; columns?: number }) {
  const { values, update, clear, count } = filters;
  const options = useFilterOptions(values.clientId);

  return (
    <Stack gap="sm">
      <SimpleGrid cols={columns} spacing="sm" verticalSpacing="sm">
        <MultiSelect
          label="Group"
          placeholder={values.groupId.length ? undefined : "Any group"}
          data={options.groups}
          value={toValues(values.groupId)}
          onChange={(v) => update({ groupId: toIds(v) })}
          clearable
          {...STEADY_SELECT}
        />
        <MultiSelect
          label="Client"
          placeholder={values.clientId.length ? undefined : "Any client"}
          data={options.clients}
          value={toValues(values.clientId)}
          onChange={(v) => {
            const clientIds = toIds(v);
            // Projects of clients no longer picked would leave the list empty.
            const projectIds = values.projectId.filter((id) => {
              const project = options.allProjects.find((p) => p.id === id);
              return !project || clientIds.length === 0 || clientIds.includes(project.clientId);
            });
            update({ clientId: clientIds, projectId: projectIds });
          }}
          searchable
          clearable
          {...STEADY_SELECT}
        />
        <MultiSelect
          label="Project"
          placeholder={values.projectId.length ? undefined : "Any project"}
          data={options.projects}
          value={toValues(values.projectId)}
          onChange={(v) => update({ projectId: toIds(v) })}
          searchable
          clearable
          nothingFoundMessage="No projects"
          {...STEADY_SELECT}
        />
        <Stack gap={4}>
          <MultiSelect
            label="Tags"
            placeholder={values.tagId.length ? undefined : "Any tag"}
            data={options.tags}
            value={toValues(values.tagId)}
            onChange={(v) => update({ tagId: toIds(v) })}
            searchable
            clearable
            {...STEADY_SELECT}
          />
          {values.tagId.length > 1 && (
            <Group gap="xs">
              <Text size="xs" c="dimmed">
                Match
              </Text>
              <SegmentedControl
                size="xs"
                data={[
                  { value: "any", label: "Any of them" },
                  { value: "all", label: "All of them" },
                ]}
                value={values.tagMatch}
                onChange={(v) => update({ tagMatch: v as "any" | "all" })}
              />
            </Group>
          )}
        </Stack>
      </SimpleGrid>
      <Stack gap={4}>
        <Text size="sm" fw={500}>
          Priority
        </Text>
        <Chip.Group
          multiple
          value={values.priority}
          onChange={(v) => update({ priority: v as TaskPriority[] })}
        >
          <Group gap="xs">
            {PRIORITIES_SHOWN.map((p) => (
              <Chip key={p} value={p} size="sm">
                {TASK_PRIORITY_LABELS[p]}
              </Chip>
            ))}
          </Group>
        </Chip.Group>
      </Stack>
      {count > 0 && (
        <Group justify="flex-end">
          <Anchor component="button" type="button" size="sm" onClick={clear}>
            Clear all
          </Anchor>
        </Group>
      )}
    </Stack>
  );
}

/** The Filters button with the count of filters in use; it opens the panel in a pop-up. */
export function TaskFiltersButton({ filters }: { filters: Filters }) {
  return (
    <Popover
      position="bottom-end"
      width={560}
      shadow="md"
      trapFocus
      // It stays where it opened while the list behind it reloads and changes the page's height.
      middlewares={{ flip: false, shift: false }}
    >
      <Popover.Target>
        <Button {...filtersButtonProps(filters.count)} />
      </Popover.Target>
      <Popover.Dropdown>
        <TaskFilterPanel filters={filters} />
      </Popover.Dropdown>
    </Popover>
  );
}

/** How the Filters button looks: highlighted, with a count, while filters are in use. */
export function filtersButtonProps(count: number) {
  return {
    variant: count > 0 ? "light" : "default",
    leftSection: <IconFilter size={16} />,
    children: `Filters${count > 0 ? ` (${count})` : ""}`,
  } as const;
}

/** The filters in use as chips under the search, each with an × to drop it. */
export function TaskFilterChips({ filters }: { filters: Filters }) {
  const { values, update, clear, count } = filters;
  const options = useFilterOptions(values.clientId);
  if (count === 0) return null;

  const labels: Record<IdFilter, string> = {
    groupId: "Group",
    clientId: "Client",
    projectId: "Project",
    tagId: "Tag",
  };
  const chips: { key: string; label: ReactNode; remove: () => void }[] = [];
  for (const key of ID_FILTERS) {
    for (const id of values[key]) {
      chips.push({
        key: `${key}-${id}`,
        label: `${labels[key]}: ${options.names[key].get(id) ?? `#${id}`}`,
        remove: () => update({ [key]: values[key].filter((other) => other !== id) }),
      });
    }
  }
  for (const p of values.priority) {
    chips.push({
      key: `priority-${p}`,
      label: `Priority: ${TASK_PRIORITY_LABELS[p]}`,
      remove: () => update({ priority: values.priority.filter((other) => other !== p) }),
    });
  }

  return (
    <Group gap={6} wrap="wrap">
      {chips.map((chip) => (
        <Pill
          key={chip.key}
          size="md"
          withRemoveButton
          onRemove={chip.remove}
          removeButtonProps={{ "aria-label": `Remove ${chip.label}` }}
        >
          {chip.label}
        </Pill>
      ))}
      {values.tagId.length > 1 && values.tagMatch === "all" && (
        <Text size="xs" c="dimmed">
          (all tags)
        </Text>
      )}
      <Anchor component="button" type="button" size="sm" onClick={clear}>
        Clear all
      </Anchor>
    </Group>
  );
}
