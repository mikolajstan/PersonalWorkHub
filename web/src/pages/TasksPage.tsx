import {
  Box,
  Button,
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
import { IconSearch } from "@tabler/icons-react";
import {
  TASK_GROUPING_LABELS,
  TASK_GROUPINGS,
  type TaskGrouping,
  type TaskListQuery,
  type TaskView,
} from "@workhub/shared";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { NewTaskButton } from "../components/tasks/NewTask";
import {
  filtersButtonProps,
  TaskFilterChips,
  TaskFilterPanel,
  TaskFiltersButton,
  useTaskFilters,
} from "../components/tasks/TaskFilters";
import { TaskList } from "../components/tasks/TaskList";
import { todayDate } from "../lib/format";
import { useShortcut } from "../shortcuts/registry";
import { takeSearchFocus } from "../shortcuts/searchFocus";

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
  // can link to it. Changing it, or a filter, re-renders the page, which builds a new query,
  // and TaskList loads the matching tasks.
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
  // The filters live in the address too (see useTaskFilters), so a reload keeps them. The
  // search box keeps its own text while typing and writes it to the address once typing pauses.
  const filters = useTaskFilters();
  const urlSearch = params.get("q") ?? "";
  const [search, setSearch] = useState(urlSearch);
  // Wait until typing pauses before searching, instead of on every key.
  const [debouncedSearch] = useDebouncedValue(search, 250);
  // What the box last wrote to the address, to tell its own changes from outside ones.
  const writtenSearch = useRef(urlSearch);
  useEffect(() => {
    const q = debouncedSearch.trim();
    if (q === writtenSearch.current) return;
    writtenSearch.current = q;
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (q) next.set("q", q);
        else next.delete("q");
        return next;
      },
      { replace: true },
    );
  }, [debouncedSearch, setParams]);
  // The address changed from outside, e.g. the Tasks link in the menu, which clears it.
  useEffect(() => {
    if (urlSearch === writtenSearch.current) return;
    writtenSearch.current = urlSearch;
    setSearch(urlSearch);
  }, [urlSearch]);
  // How the list is split into sections. It's a habit rather than a filter, so this browser
  // remembers it.
  const [storedGrouping, setGrouping] = useLocalStorage<TaskGrouping>({
    key: "workhub.tasks.groupBy",
    defaultValue: "priority",
  });
  const groupBy = TASK_GROUPINGS.includes(storedGrouping) ? storedGrouping : "priority";

  const isPhone = useMediaQuery("(max-width: 36em)");
  const [filtersOpened, filtersOpen] = useDisclosure(false);
  const { values } = filters;

  const searchInput = useRef<HTMLInputElement>(null);
  const focusSearch = () => {
    searchInput.current?.focus();
    searchInput.current?.select();
  };
  useShortcut("search", focusSearch);
  // "/" was pressed on another page.
  useEffect(() => {
    if (takeSearchFocus()) focusSearch();
  }, []);

  const query: TaskListQuery = {
    view,
    groupId: values.groupId,
    clientId: values.clientId,
    projectId: values.projectId,
    tagId: values.tagId,
    tagMatch: values.tagId.length > 1 && values.tagMatch === "all" ? "all" : undefined,
    priority: values.priority,
    q: urlSearch || undefined,
    includeSubtasks: VIEWS_WITH_SUBTASKS.includes(view) ? "true" : undefined,
    today: todayDate(),
  };
  // A new task starts with the client and project the list shows, when it shows just one.
  const newTaskDefaults = {
    clientId: values.clientId.length === 1 ? values.clientId[0] : undefined,
    projectId: values.projectId.length === 1 ? values.projectId[0] : undefined,
  };
  const searchBox = (
    <Box style={{ flex: 1 }} maw={isPhone ? undefined : 560}>
      <Tooltip label={SEARCH_HELP} multiline w={300} openDelay={500}>
        <TextInput
          ref={searchInput}
          placeholder="Search"
          leftSection={<IconSearch size={16} />}
          value={search}
          onChange={(event) => setSearch(event.currentTarget.value)}
          onKeyDown={(event) => {
            // The keyboard's way out of the box; the text and the list stay.
            if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
            event.preventDefault();
            event.currentTarget.blur();
          }}
          // The down arrow goes from here into the list (see AppShortcuts).
          data-list-search
          miw={160}
          aria-description={SEARCH_HELP}
        />
      </Tooltip>
    </Box>
  );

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

      <Stack gap="xs">
        <Group gap="xs" wrap="nowrap">
          {searchBox}
          {isPhone ? (
            // On a phone a pop-up wouldn't fit: the panel opens under the button instead.
            <Button
              {...filtersButtonProps(filters.count)}
              onClick={filtersOpen.toggle}
              aria-expanded={filtersOpened}
            />
          ) : (
            <TaskFiltersButton filters={filters} />
          )}
        </Group>
        {/* Shown at once rather than sliding open: on a phone the slide stutters behind the
            frosted panels. */}
        {isPhone && filtersOpened && <TaskFilterPanel filters={filters} columns={1} />}
        <TaskFilterChips filters={filters} />
      </Stack>

      <TaskList
        query={query}
        groupBy={groupBy}
        emptyText={VIEWS.find((v) => v.value === view)!.empty}
      />
    </Stack>
  );
}
