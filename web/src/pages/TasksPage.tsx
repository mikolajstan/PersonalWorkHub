import {
  Group,
  ScrollArea,
  SegmentedControl,
  Select,
  Stack,
  TextInput,
  Title,
} from "@mantine/core";
import { useDebouncedValue, useMediaQuery } from "@mantine/hooks";
import { IconSearch } from "@tabler/icons-react";
import {
  TASK_PRIORITIES,
  TASK_PRIORITY_LABELS,
  type TaskListQuery,
  type TaskPriority,
  type TaskView,
} from "@workhub/shared";
import { useState } from "react";
import { useSearchParams } from "react-router";
import { useClients } from "../api/clients";
import { useGroups } from "../api/groups";
import { useTags } from "../api/tags";
import { QuickAddTask } from "../components/tasks/QuickAddTask";
import { TaskList } from "../components/tasks/TaskList";
import { todayDate } from "../lib/format";

const VIEWS: { value: TaskView; label: string; empty: string }[] = [
  { value: "open", label: "Open", empty: "Nothing to do. Add a task above." },
  { value: "today", label: "Today", empty: "Nothing due today or overdue." },
  { value: "upcoming", label: "Next 7 days", empty: "Nothing due in the next 7 days." },
  { value: "stuck", label: "Stuck", empty: "No stuck tasks. Nice." },
  { value: "closed", label: "Done", empty: "No finished tasks yet." },
  { value: "all", label: "All", empty: "No tasks yet. Add one above." },
];

/** Views where subtasks matter on their own (they have their own due dates and status). */
const VIEWS_WITH_SUBTASKS: TaskView[] = ["today", "upcoming", "stuck"];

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
  const [tagId, setTagId] = useState<string | null>(null);
  const [priority, setPriority] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  // Wait until typing pauses before searching, instead of on every key.
  const [debouncedSearch] = useDebouncedValue(search, 250);

  const groups = useGroups();
  const clients = useClients();
  const tags = useTags();
  const isPhone = useMediaQuery("(max-width: 36em)");

  const query: TaskListQuery = {
    view,
    groupId: groupId ? Number(groupId) : undefined,
    clientId: clientId ? Number(clientId) : undefined,
    tagId: tagId ? Number(tagId) : undefined,
    priority: (priority as TaskPriority | null) ?? undefined,
    q: debouncedSearch.trim() || undefined,
    includeSubtasks: VIEWS_WITH_SUBTASKS.includes(view) ? "true" : undefined,
    today: todayDate(),
  };

  return (
    <Stack maw={960}>
      <Title order={2}>Tasks</Title>
      <QuickAddTask defaults={{ clientId: clientId ? Number(clientId) : undefined }} />

      {/* On a phone the views get smaller so all six fit; on a very narrow screen they scroll. */}
      <ScrollArea type="never">
        <SegmentedControl
          data={VIEWS.map(({ value, label }) => ({ value, label }))}
          value={view}
          onChange={(value) => setView(value as TaskView)}
          size={isPhone ? "xs" : "sm"}
          fullWidth={isPhone}
        />
      </ScrollArea>

      <Group gap="xs" grow preventGrowOverflow={false} wrap="wrap">
        <TextInput
          placeholder="Search"
          leftSection={<IconSearch size={16} />}
          value={search}
          onChange={(event) => setSearch(event.currentTarget.value)}
          miw={160}
        />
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
          onChange={setClientId}
          searchable
          clearable
          miw={140}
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

      <TaskList query={query} emptyText={VIEWS.find((v) => v.value === view)!.empty} />
    </Stack>
  );
}
