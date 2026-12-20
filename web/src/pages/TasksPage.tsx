import {
  Box,
  Button,
  Collapse,
  Group,
  ScrollArea,
  SegmentedControl,
  Select,
  Stack,
  Text,
  TextInput,
  Title,
  Tooltip,
} from "@mantine/core";
import { useDebouncedValue, useDisclosure, useLocalStorage, useMediaQuery } from "@mantine/hooks";
import { IconFilter, IconSearch } from "@tabler/icons-react";
import {
  TASK_GROUPING_LABELS,
  TASK_GROUPINGS,
  TASK_PRIORITIES,
  TASK_PRIORITY_LABELS,
  type TaskGrouping,
  type TaskListQuery,
  type TaskPriority,
  type TaskView,
} from "@workhub/shared";
import { useState } from "react";
import { useSearchParams } from "react-router";
import { useClients, useProjects } from "../api/clients";
import { useGroups } from "../api/groups";
import { useTags } from "../api/tags";
import { NewTaskButton } from "../components/tasks/NewTask";
import { TaskList } from "../components/tasks/TaskList";
import { todayDate } from "../lib/format";

const VIEWS: { value: TaskView; label: string; empty: string }[] = [
  { value: "open", label: "Open", empty: "Nothing to do." },
  { value: "today", label: "Today", empty: "Nothing due today or overdue." },
  { value: "upcoming", label: "Next 7 days", empty: "Nothing due in the next 7 days." },
  { value: "stuck", label: "Stuck", empty: "No stuck tasks. Nice." },
  { value: "done", label: "Done", empty: "No finished tasks yet." },
  { value: "cancelled", label: "Cancelled", empty: "No cancelled tasks." },
  { value: "all", label: "All", empty: "No tasks yet. Add one above." },
];

/** Views where subtasks matter on their own (they have their own due dates and status). */
const VIEWS_WITH_SUBTASKS: TaskView[] = ["today", "upcoming", "stuck"];

/** What the search box looks in, as its tooltip says (q in GET /api/tasks). */
const SEARCH_HELP =
  "Finds tasks by number (#42), title, client, project, tags, status, priority, CRM link, due date or alert (2026-12-15, 15.12, 15 Dec) and notes. Every word has to match.";

export function TasksPage() {
  // The view is kept in the address (/tasks?view=stuck), so other pages, like the dashboard,
  // can link to it. The other filters are React state: changing one re-renders the page,
  // which builds a new query, and TaskList loads the matching tasks.
  const [params, setParams] = useSearchParams();
  const view = VIEWS.find((v) => v.value === params.get("view"))?.value ?? "open";
  const setView = (value: TaskView) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value === "open") next.delete("view");
        else next.set("view", value);
        return next;
      },
      // Switching views replaces the address instead of adding a step to the browser history,
      // so Back still leaves the page.
      { replace: true },
    );
  const [groupId, setGroupId] = useState<string | null>(null);
  const [clientId, setClientId] = useState<string | null>(null);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [tagId, setTagId] = useState<string | null>(null);
  const [priority, setPriority] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  // Wait until typing pauses before searching, instead of on every key.
  const [debouncedSearch] = useDebouncedValue(search, 250);
  // How the list is split into sections. It's a habit rather than a filter, so this browser
  // remembers it.
  const [storedGrouping, setGrouping] = useLocalStorage<TaskGrouping>({
    key: "workhub.tasks.groupBy",
    defaultValue: "priority",
  });
  const groupBy = TASK_GROUPINGS.includes(storedGrouping) ? storedGrouping : "priority";

  const groups = useGroups();
  const clients = useClients();
  const projects = useProjects();
  const tags = useTags();
  const isPhone = useMediaQuery("(max-width: 36em)");
  const [filtersOpened, filtersOpen] = useDisclosure(false);
  const activeFilters = [groupId, clientId, projectId, tagId, priority].filter(Boolean).length;

  const clientNames = new Map((clients.data ?? []).map((c) => [c.id, c.name]));
  // With a client picked, only its projects; otherwise all of them, named with their client.
  const projectOptions = (projects.data ?? [])
    .filter((p) => !clientId || p.clientId === Number(clientId))
    .map((p) => ({
      value: String(p.id),
      label: clientId ? p.name : `${clientNames.get(p.clientId) ?? "?"} · ${p.name}`,
    }));

  const query: TaskListQuery = {
    view,
    groupId: groupId ? Number(groupId) : undefined,
    clientId: clientId ? Number(clientId) : undefined,
    projectId: projectId ? Number(projectId) : undefined,
    tagId: tagId ? Number(tagId) : undefined,
    priority: (priority as TaskPriority | null) ?? undefined,
    q: debouncedSearch.trim() || undefined,
    includeSubtasks: VIEWS_WITH_SUBTASKS.includes(view) ? "true" : undefined,
    today: todayDate(),
  };
  const newTaskDefaults = {
    clientId: clientId ? Number(clientId) : undefined,
    projectId: projectId ? Number(projectId) : undefined,
  };

  return (
    <Stack>
      <Group justify="space-between">
        <Title order={2}>Tasks</Title>
        <NewTaskButton defaults={newTaskDefaults} />
      </Group>

      <Group justify="space-between" gap="sm" wrap="wrap">
        {/* On a phone the views get smaller so all six fit; on a very narrow screen they scroll. */}
        <ScrollArea type="never" maw="100%">
          <SegmentedControl
            data={VIEWS.map(({ value, label }) => ({ value, label }))}
            value={view}
            onChange={(value) => setView(value as TaskView)}
            size={isPhone ? "xs" : "sm"}
            fullWidth={isPhone}
          />
        </ScrollArea>
        <Group gap="xs" wrap="nowrap">
          <Text size="sm" c="dimmed" component="label" htmlFor="task-group-by">
            Group by
          </Text>
          <Select
            id="task-group-by"
            data={TASK_GROUPINGS.map((value) => ({ value, label: TASK_GROUPING_LABELS[value] }))}
            value={groupBy}
            onChange={(value) => value && setGrouping(value as TaskGrouping)}
            allowDeselect={false}
            w={130}
            size={isPhone ? "xs" : "sm"}
          />
        </Group>
      </Group>

      {isPhone ? (
        // On a phone the five filters would fill the screen: they wait behind a button, which
        // counts the ones in use.
        <Stack gap="xs">
          <Group gap="xs" wrap="nowrap">
            <Box style={{ flex: 1 }}>
              <Tooltip label={SEARCH_HELP} multiline w={300} openDelay={500}>
                <TextInput
                  placeholder="Search"
                  leftSection={<IconSearch size={16} />}
                  value={search}
                  onChange={(event) => setSearch(event.currentTarget.value)}
                  miw={160}
                  aria-description={SEARCH_HELP}
                />
              </Tooltip>
            </Box>
            <Button
              variant={activeFilters > 0 ? "light" : "default"}
              leftSection={<IconFilter size={16} />}
              onClick={filtersOpen.toggle}
              aria-expanded={filtersOpened}
            >
              Filters{activeFilters > 0 ? ` (${activeFilters})` : ""}
            </Button>
          </Group>
          <Collapse expanded={filtersOpened}>
            <Stack gap="xs">
              <Select
                placeholder="All groups"
                data={(groups.data ?? []).map((g) => ({ value: String(g.id), label: g.name }))}
                value={groupId}
                onChange={setGroupId}
                clearable
                miw={140}
              />
              <Select
                placeholder="All clients"
                data={(clients.data ?? []).map((c) => ({ value: String(c.id), label: c.name }))}
                value={clientId}
                onChange={(value) => {
                  setClientId(value);
                  // A project of another client would leave the list empty.
                  const project = projects.data?.find((p) => String(p.id) === projectId);
                  if (value && project && project.clientId !== Number(value)) setProjectId(null);
                }}
                searchable
                clearable
                miw={140}
              />
              <Select
                placeholder="All projects"
                data={projectOptions}
                value={projectId}
                onChange={setProjectId}
                searchable
                clearable
                miw={140}
                nothingFoundMessage="No projects"
              />
              <Select
                placeholder="All tags"
                data={(tags.data ?? []).map((t) => ({ value: String(t.id), label: t.name }))}
                value={tagId}
                onChange={setTagId}
                searchable
                clearable
                miw={120}
              />
              <Select
                placeholder="Any priority"
                data={TASK_PRIORITIES.filter((p) => p !== "none").map((p) => ({
                  value: p,
                  label: TASK_PRIORITY_LABELS[p],
                }))}
                value={priority}
                onChange={setPriority}
                clearable
                miw={120}
              />
            </Stack>
          </Collapse>
        </Stack>
      ) : (
        <Group gap="xs" grow preventGrowOverflow={false} wrap="wrap">
          <Tooltip label={SEARCH_HELP} multiline w={300} openDelay={500}>
            <TextInput
              placeholder="Search"
              leftSection={<IconSearch size={16} />}
              value={search}
              onChange={(event) => setSearch(event.currentTarget.value)}
              miw={160}
              aria-description={SEARCH_HELP}
            />
          </Tooltip>
          <Select
            placeholder="All groups"
            data={(groups.data ?? []).map((g) => ({ value: String(g.id), label: g.name }))}
            value={groupId}
            onChange={setGroupId}
            clearable
            miw={140}
          />
          <Select
            placeholder="All clients"
            data={(clients.data ?? []).map((c) => ({ value: String(c.id), label: c.name }))}
            value={clientId}
            onChange={(value) => {
              setClientId(value);
              // A project of another client would leave the list empty.
              const project = projects.data?.find((p) => String(p.id) === projectId);
              if (value && project && project.clientId !== Number(value)) setProjectId(null);
            }}
            searchable
            clearable
            miw={140}
          />
          <Select
            placeholder="All projects"
            data={projectOptions}
            value={projectId}
            onChange={setProjectId}
            searchable
            clearable
            miw={140}
            nothingFoundMessage="No projects"
          />
          <Select
            placeholder="All tags"
            data={(tags.data ?? []).map((t) => ({ value: String(t.id), label: t.name }))}
            value={tagId}
            onChange={setTagId}
            searchable
            clearable
            miw={120}
          />
          <Select
            placeholder="Any priority"
            data={TASK_PRIORITIES.filter((p) => p !== "none").map((p) => ({
              value: p,
              label: TASK_PRIORITY_LABELS[p],
            }))}
            value={priority}
            onChange={setPriority}
            clearable
            miw={120}
          />
        </Group>
      )}

      <TaskList
        query={query}
        groupBy={groupBy}
        emptyText={VIEWS.find((v) => v.value === view)!.empty}
      />
    </Stack>
  );
}
