import {
  Group,
  Highlight,
  Kbd,
  Text,
  useComputedColorScheme,
  useMantineColorScheme,
} from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import { createSpotlight, Spotlight, type SpotlightStore } from "@mantine/spotlight";
import {
  IconBuilding,
  IconCircle,
  IconCircleCheckFilled,
  IconCircleXFilled,
  IconFolder,
  IconKeyboard,
  IconList,
  IconMoon,
  IconPlus,
  IconSearch,
  IconSun,
  IconTerminal2,
} from "@tabler/icons-react";
import { keepPreviousData, useQueries, useQuery } from "@tanstack/react-query";
import { isClosedCategory, type Task, type TaskDetail } from "@workhub/shared";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router";
import { api } from "../api/client";
import { useClients, useProjects } from "../api/clients";
import { tasksQuery } from "../api/tasks";
import { useStatuses } from "../api/taskStatuses";
import { useOpenTask } from "../components/tasks/useOpenTask";
import { NAV_ITEMS, SETTINGS_ITEM } from "../layout/navItems";
import { taskLabel } from "../lib/format";
import { useBindings } from "./bindings";
import { matchesAll } from "./match";
import { setOverlay } from "./overlays";
import { readOpened, type Opened } from "./recent";
import { runShortcut } from "./registry";
import { ShortcutKeys } from "./ShortcutKeys";

interface Item {
  key: string;
  icon: ReactNode;
  title: string;
  /** Under the title, e.g. the client and project. */
  detail?: string;
  /** At the right: a status, or the keys that do the same. */
  aside?: ReactNode;
  dimmed?: boolean;
  run: () => void;
}

interface Section {
  label: string;
  items: Item[];
}

/** Words found in a result stand out by weight alone. */
const FOUND = { background: "none", color: "inherit", fontWeight: 700 };

const TASKS_SHOWN = 8;
const NAMES_SHOWN = 5;
const OPENED_SHOWN = 5;

/** The command bar (Cmd+K): goes to a task, client, project or page, and runs a few actions. */
export default function CommandBar({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const [[store, bar]] = useState(() => createSpotlight());
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (opened) bar.open();
    else bar.close();
  }, [opened, bar]);

  const { sections, pending, words } = useResults(query.trim(), opened);
  const listed = sections.filter((section) => section.items.length > 0);
  // The text Enter was pressed on before its tasks came: opened once they're in.
  const entered = useRef<string | null>(null);
  useEffect(() => {
    if (!opened) entered.current = null;
  }, [opened]);

  return (
    <Spotlight.Root
      store={store}
      shortcut={null}
      query={query}
      onQueryChange={setQuery}
      onSpotlightClose={onClose}
      scrollable
      maxHeight="min(60vh, 440px)"
    >
      <Spotlight.Search
        placeholder="Go to a task, client, project or page"
        leftSection={<IconSearch size={18} stroke={1.6} />}
        aria-label="Go to a task, client, project or page"
        // Enter before the tasks came would open something else than what's about to be first,
        // so it waits for them.
        onKeyDownCapture={(event) => {
          if (event.key !== "Enter" || !pending) return;
          event.preventDefault();
          event.stopPropagation();
          entered.current = query;
        }}
      />
      <Spotlight.ActionsList>
        <SelectFirst
          store={store}
          // Also run when the wait ends with the same results, for an Enter that waited.
          results={`${pending}:${listed.flatMap((section) => section.items.map((item) => item.key))}`}
          onSelected={(first) => {
            if (pending || entered.current !== query) return;
            entered.current = null;
            first.click();
          }}
        />
        {pending && (
          <Text size="sm" c="dimmed" px="md" py="xs">
            Searching tasks…
          </Text>
        )}
        {listed.map((section) => (
          <Spotlight.ActionsGroup key={section.label} label={section.label}>
            {section.items.map((item) => (
              <Spotlight.Action key={item.key} onClick={item.run} py={8}>
                <Group gap="sm" wrap="nowrap" w="100%" opacity={item.dimmed ? 0.6 : 1}>
                  <span style={{ display: "flex", flexShrink: 0 }}>{item.icon}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <Highlight size="sm" truncate highlight={words} highlightStyles={FOUND}>
                      {item.title}
                    </Highlight>
                    {item.detail && (
                      <Text size="xs" opacity={0.7} truncate>
                        {item.detail}
                      </Text>
                    )}
                  </div>
                  {item.aside}
                </Group>
              </Spotlight.Action>
            ))}
          </Spotlight.ActionsGroup>
        ))}
      </Spotlight.ActionsList>
      <Spotlight.Footer>
        <Group gap="lg" py={6}>
          <Hint keys={["↑", "↓"]} does="choose" />
          <Hint keys={["Enter"]} does="open" />
          <Hint keys={["Esc"]} does="close" />
        </Group>
      </Spotlight.Footer>
    </Spotlight.Root>
  );
}

function Hint({ keys, does }: { keys: string[]; does: string }) {
  return (
    <Group gap={4} wrap="nowrap">
      {keys.map((key) => (
        <Kbd key={key} size="xs">
          {key}
        </Kbd>
      ))}
      <Text size="xs" c="dimmed">
        {does}
      </Text>
    </Group>
  );
}

/** Keeps the first result selected, on opening and whenever the results change. */
function SelectFirst({
  store,
  results,
  onSelected,
}: {
  store: SpotlightStore;
  results: string;
  onSelected: (first: HTMLElement) => void;
}) {
  const selected = useRef(onSelected);
  useEffect(() => {
    selected.current = onSelected;
  });
  useEffect(() => {
    // After the list has drawn and told the store about itself. Spotlight only does this itself
    // when the text changes, not when results arrive.
    const frame = requestAnimationFrame(() => {
      const list = document.getElementById(store.getState().listId);
      list?.querySelectorAll("[data-selected]").forEach((a) => a.removeAttribute("data-selected"));
      const first = list?.querySelector<HTMLElement>("[data-action]");
      first?.setAttribute("data-selected", "true");
      first?.scrollIntoView({ block: "nearest" });
      store.updateState((state) => ({ ...state, selected: first ? 0 : -1 }));
      if (first) selected.current(first);
    });
    return () => cancelAnimationFrame(frame);
  }, [store, results]);
  return null;
}

/** What the bar lists for the text typed. */
function useResults(query: string, opened: boolean) {
  const words = query.split(/\s+/).filter(Boolean);
  const typing = words.length > 0;
  const [debounced] = useDebouncedValue(query, 150);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { openTask, openNewTask, openTaskId, isNewTask } = useOpenTask();
  const statuses = useStatuses();
  const bindings = useBindings();
  const clients = useClients();
  const projects = useProjects();
  const scheme = useComputedColorScheme("light");
  const { setColorScheme } = useMantineColorScheme();

  const found = useQuery({
    ...tasksQuery({
      view: "all",
      q: debounced || undefined,
      includeSubtasks: "true",
      limit: TASKS_SHOWN,
    }),
    enabled: opened && debounced !== "",
    placeholderData: keepPreviousData,
  });
  // Only the results of the text now in the box are shown.
  const pending =
    typing &&
    (debounced !== query || found.isPlaceholderData || (found.isPending && !found.isError));

  const lately = opened && !typing ? readOpened() : [];
  const openNow = /^\/(clients|projects)\/(\d+)$/.exec(pathname);
  const others = lately.filter((item) =>
    item.type === "task"
      ? item.id !== openTaskId
      : !(openNow && openNow[1] === `${item.type}s` && Number(openNow[2]) === item.id),
  );
  const latelyTasks = useQueries({
    queries: others
      .filter((item) => item.type === "task")
      .map((item) => ({
        queryKey: ["task", item.id],
        queryFn: () => api.get<TaskDetail>(`/tasks/${item.id}`),
        enabled: opened,
        retry: false,
      })),
  });

  const clientItem = (id: number, name: string): Item => ({
    key: `client-${id}`,
    icon: <IconBuilding size={18} stroke={1.6} />,
    title: name,
    run: () => void navigate(`/clients/${id}`),
  });
  const projectItem = (id: number, name: string, clientId: number): Item => ({
    key: `project-${id}`,
    icon: <IconFolder size={18} stroke={1.6} />,
    title: name,
    detail: clients.data?.find((client) => client.id === clientId)?.name,
    run: () => void navigate(`/projects/${id}`),
  });
  const taskItem = (task: Task): Item => {
    const closed = isClosedCategory(task.statusCategory);
    const Icon =
      task.statusCategory === "done"
        ? IconCircleCheckFilled
        : task.statusCategory === "cancelled"
          ? IconCircleXFilled
          : IconCircle;
    return {
      key: `task-${task.id}`,
      icon: <Icon size={18} />,
      title: taskLabel(task.id, task.title),
      detail: [task.clientName, task.projectName].filter(Boolean).join(" · "),
      aside: (
        <Text size="xs" opacity={0.7} style={{ flexShrink: 0 }}>
          {statuses.label(task.status)}
        </Text>
      ),
      dimmed: closed,
      run: () => openTask(task.id),
    };
  };
  const openedItem = (item: Opened): Item | null => {
    if (item.type === "task") {
      const task = latelyTasks.find((result) => result.data?.id === item.id)?.data;
      return task ? taskItem(task) : null;
    }
    if (item.type === "client") {
      const client = clients.data?.find((c) => c.id === item.id);
      return client ? clientItem(client.id, client.name) : null;
    }
    const project = projects.data?.find((p) => p.id === item.id);
    return project ? projectItem(project.id, project.name, project.clientId) : null;
  };

  const keysFor = (keys: string | null) => (keys ? <ShortcutKeys keys={keys} /> : undefined);
  // The terminal's button says whether the module is on and the terminal can run here.
  const terminal = opened
    ? document.querySelector<HTMLButtonElement>("[data-open-terminal]:not(:disabled)")
    : null;
  const actions: Item[] = [
    ...(isNewTask
      ? []
      : [
          {
            key: "new-task",
            icon: <IconPlus size={18} stroke={1.6} />,
            title: "New task",
            aside: keysFor(bindings.newTask),
            // As the page's own button would, with its defaults.
            run: () => void runShortcut("newTask"),
          },
        ]),
    ...(terminal
      ? [
          {
            key: "terminal",
            icon: <IconTerminal2 size={18} stroke={1.6} />,
            title: "Open the terminal",
            run: () => terminal.click(),
          },
        ]
      : []),
    {
      key: "scheme",
      icon:
        scheme === "dark" ? (
          <IconSun size={18} stroke={1.6} />
        ) : (
          <IconMoon size={18} stroke={1.6} />
        ),
      title: `Switch to ${scheme === "dark" ? "light" : "dark"}`,
      run: () => setColorScheme(scheme === "dark" ? "light" : "dark"),
    },
    {
      key: "shortcuts",
      icon: <IconKeyboard size={18} stroke={1.6} />,
      title: "Keyboard shortcuts",
      aside: keysFor(bindings.shortcutList),
      run: () => setOverlay("shortcutList"),
    },
  ];
  const pages: Item[] = [...NAV_ITEMS, SETTINGS_ITEM].map((page) => ({
    key: page.to,
    icon: <page.icon size={18} stroke={1.6} />,
    title: page.label,
    run: () => void navigate(page.to),
  }));

  let sections: Section[];
  if (!typing) {
    sections = [
      {
        label: "Opened lately",
        items: others
          .map(openedItem)
          .filter((item) => item !== null)
          .slice(0, OPENED_SHOWN),
      },
      { label: "Actions", items: actions },
      { label: "Pages", items: pages },
    ];
  } else {
    const named = (name: string) => matchesAll(name, words);
    sections = [
      { label: "Tasks", items: pending ? [] : (found.data?.items ?? []).map(taskItem) },
      {
        label: "Clients",
        items: (clients.data ?? [])
          .filter((client) => named(client.name))
          .slice(0, NAMES_SHOWN)
          .map((client) => clientItem(client.id, client.name)),
      },
      {
        label: "Projects",
        items: (projects.data ?? [])
          .filter((project) => named(project.name))
          .slice(0, NAMES_SHOWN)
          .map((project) => projectItem(project.id, project.name, project.clientId)),
      },
      { label: "Pages", items: pages.filter((item) => named(item.title)) },
      { label: "Actions", items: actions.filter((item) => named(item.title)) },
      {
        label: "With this text",
        items: [
          ...(isNewTask
            ? []
            : [
                {
                  key: "new-task-titled",
                  icon: <IconPlus size={18} stroke={1.6} />,
                  title: `New task "${query}"`,
                  run: () => openNewTask({ title: query }),
                },
              ]),
          {
            key: "show-all",
            icon: <IconList size={18} stroke={1.6} />,
            title: "Show all matches on the Tasks page",
            run: () => void navigate(`/tasks?${new URLSearchParams({ view: "all", q: query })}`),
          },
        ],
      },
    ];
  }

  return { sections, pending, words };
}
