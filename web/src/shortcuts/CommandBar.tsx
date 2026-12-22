import { Modal, useComputedColorScheme, useMantineColorScheme } from "@mantine/core";
import { useDebouncedValue, useWindowEvent } from "@mantine/hooks";
import {
  IconCircle,
  IconCircleCheckFilled,
  IconCircleXFilled,
  IconFolder,
  IconKeyboard,
  IconLayoutGrid,
  IconList,
  IconMoon,
  IconPlus,
  IconSun,
  IconTerminal2,
} from "@tabler/icons-react";
import { keepPreviousData, useQueries, useQuery } from "@tanstack/react-query";
import { isClosedCategory, type Task, type TaskDetail, type TaskList } from "@workhub/shared";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { api, apiFetch } from "../api/client";
import { useClients, useProjects } from "../api/clients";
import { tasksQuery } from "../api/tasks";
import { useStatuses } from "../api/taskStatuses";
import {
  GlassSearch,
  type GlassSearchItem,
  type GlassSearchLayer,
} from "../components/liquid-glass/glass-search";
import "../components/liquid-glass/liquid-glass.css";
import { useOpenTask } from "../components/tasks/useOpenTask";
import { NAV_ITEMS, SETTINGS_ITEM } from "../layout/navItems";
import { taskLabel } from "../lib/format";
import { queryString } from "../lib/query-string";
import type { ShortcutId } from "./actions";
import { getBindings, useBindings } from "./bindings";
import classes from "./CommandBar.module.css";
import { comboParts, eventCombo, IS_MAC } from "./keys";
import { matchesAll } from "./match";
import { setOverlay } from "./overlays";
import { readOpened, type Opened } from "./recent";
import { runShortcut } from "./registry";

type Item = GlassSearchItem & { run: () => void };

type LayerName = "tasks" | "clients" | "projects" | "pages";

interface Layer extends GlassSearchLayer {
  value: LayerName;
  items: Item[];
}

const NAME = "Go to a task, client, project or page";
/** The shortcuts that look in one layer, in the layers' order. */
const LAYER_ACTIONS: ShortcutId[] = ["barTasks", "barClients", "barProjects", "barPages"];
const TASKS_SHOWN = 8;
const NAMES_SHOWN = 5;
/** The component ranks what it lists: everything alike keeps the layers' own order, */
const FOUND = 1;
/** and what makes something of the text comes after all of it. */
const NEW_TASK = 0.5;
const SHOW_ALL = 0.4;

const navIcon = (to: string) => {
  const Icon = NAV_ITEMS.find((item) => item.to === to)!.icon;
  return <Icon size={20} stroke={1.6} />;
};

/**
 * The command bar (Cmd+/): goes to a task, client, project or page, and runs a few actions. The
 * Modal gives it the dialog, the focus trap and the click beside it.
 */
export default function CommandBar({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  return (
    <Modal.Root
      opened={opened}
      onClose={onClose}
      // Both done by the bar itself, see Bar.
      closeOnEscape={false}
      returnFocus={false}
      // Gone at once when closed, so it's never in the way of the next key.
      transitionProps={{ duration: 0 }}
      zIndex="var(--mantine-z-index-max)"
      padding={0}
      classNames={{ inner: classes.inner, content: classes.content }}
    >
      <Modal.Overlay className={classes.overlay} backgroundOpacity={0.3} blur={0} />
      <Modal.Content aria-label={NAME}>
        <Bar onClose={onClose} />
      </Modal.Content>
    </Modal.Root>
  );
}

/** The bar while it's open: each opening starts afresh. */
function Bar({ onClose }: { onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [layer, setLayer] = useState<LayerName | null>(null);
  const { layers, pending } = useLayers(query.trim(), layer);
  const bindings = useBindings();
  const bar = useRef<HTMLDivElement>(null);

  // Where focus was, to go back there when the bar closes. Taken before the Modal's focus trap
  // moves it in.
  const opener = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    opener.current = document.activeElement as HTMLElement | null;
    return () => opener.current?.focus({ preventScroll: true });
  }, []);

  function choose(item: Item) {
    // Back first, so what the choice opens takes focus from there, and returns it there.
    opener.current?.focus({ preventScroll: true });
    opener.current = null;
    onClose();
    item.run();
  }

  // The text Enter was pressed on before its tasks came: opened once they're in.
  const entered = useRef<string | null>(null);
  // Moved along the list since the text or layer last changed: Enter is then for the row seen.
  const moved = useRef(false);
  useEffect(() => {
    if (pending || entered.current !== query) return;
    entered.current = null;
    // As the component lists them.
    const first = layers
      .filter((each) => layer === null || each.value === layer)
      .flatMap((each) => each.items)
      .sort((a, b) => b.rank! - a.rank!)[0];
    if (first) choose(first);
  });

  function chooseLayer(next: LayerName | null) {
    entered.current = null;
    moved.current = false;
    setLayer(next);
  }

  // Before anything else hears the key: the component would empty the field on Escape, and the
  // browser may have a job of its own for a layer's keys (Ctrl with a digit switches tabs).
  useWindowEvent(
    "keydown",
    (event) => {
      // Keys that are part of typing a character with an IME.
      if (event.isComposing || event.keyCode === 229) return;
      const stop = () => {
        event.preventDefault();
        event.stopImmediatePropagation();
      };
      if (event.key === "Escape") {
        stop();
        onClose();
        return;
      }
      const keys = eventCombo(event);
      const current = getBindings();
      const index = keys ? LAYER_ACTIONS.findIndex((id) => current[id] === keys) : -1;
      if (index >= 0) {
        stop();
        if (event.repeat) return;
        const next = layers[index]!.value;
        chooseLayer(next === layer ? null : next);
        // It may have been on a droplet or chip that's now gone.
        bar.current?.querySelector("input")?.focus();
        return;
      }
      // The component's keys for moving along the list; a held Enter is then called off.
      const emacs = IS_MAC && event.ctrlKey && /^[np]$/.test(event.key);
      if (/^(Arrow|Page)(Up|Down)$/.test(event.key) || emacs) {
        moved.current = true;
        entered.current = null;
        return;
      }
      const inField = event.target instanceof HTMLInputElement;
      if (event.key === "Enter" && pending && !moved.current && inField) {
        stop();
        entered.current = query;
      }
    },
    { capture: true },
  );

  return (
    <div ref={bar} className={classes.bar} data-command-bar>
      <GlassSearch
        label={NAME}
        placeholder={NAME}
        layers={layers}
        layer={layer}
        onLayerChange={(next) => chooseLayer(next as LayerName | null)}
        onQueryChange={(text) => {
          entered.current = null;
          moved.current = false;
          setQuery(text);
        }}
        onAction={(item) => choose(item as Item)}
        arrive
        layersAfter={0}
        // All clients and projects, when their layer is chosen.
        limit={1000}
        empty={pending ? "Searching tasks…" : "No results"}
      />
      {/* What the droplets are, and their keys. */}
      <div className={classes.captions} aria-hidden data-glass-skip>
        {layers.map((each, index) => {
          const keys = bindings[LAYER_ACTIONS[index]!];
          const parts = keys ? comboParts(keys) : [];
          return (
            <div key={each.value} className={classes.caption}>
              <span>
                {/* No room for more than two keys: Settings and the list show them. */}
                {parts.length > 0 && parts.length <= 2 && (
                  <>
                    {parts.join(" ")}
                    <br />
                  </>
                )}
                {each.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** What the bar holds for the text typed, in its four layers. */
function useLayers(query: string, layer: LayerName | null) {
  const words = query.split(/\s+/).filter(Boolean);
  const typing = words.length > 0;
  const [debounced] = useDebouncedValue(query, 150);
  const navigate = useNavigate();
  const { openTask, openNewTask, openTaskId, isNewTask } = useOpenTask();
  const statuses = useStatuses();
  const bindings = useBindings();
  const clients = useClients();
  const projects = useProjects();
  const scheme = useComputedColorScheme("light");
  const { setColorScheme } = useMantineColorScheme();
  const tasksWanted = layer === null ? typing : layer === "tasks";

  const search = {
    view: "all",
    q: debounced || undefined,
    includeSubtasks: "true",
    // More than are shown, so that open tasks can be put first, however many closed ones match.
    limit: 1000,
  } as const;
  const found = useQuery({
    queryKey: tasksQuery(search).queryKey,
    // With the signal, so a search for text that has changed is aborted.
    queryFn: ({ signal }) => apiFetch<TaskList>(`/tasks${queryString(search)}`, { signal }),
    enabled: tasksWanted && debounced !== "",
    placeholderData: keepPreviousData,
  });

  const lately = readOpened();
  // With the Tasks layer chosen and nothing typed: those opened lately, then other open ones.
  const browsing = layer === "tasks" && !typing;
  const latelyTasks = useQueries({
    queries: lately
      .filter((item) => item.type === "task" && item.id !== openTaskId)
      .map((item) => ({
        queryKey: ["task", item.id],
        queryFn: () => api.get<TaskDetail>(`/tasks/${item.id}`),
        enabled: browsing,
        retry: false,
      })),
  });
  const open = useQuery({
    ...tasksQuery({
      view: "open",
      includeSubtasks: "true",
      // Enough to fill the list after leaving out those above it.
      limit: TASKS_SHOWN + latelyTasks.length + 1,
    }),
    enabled: browsing,
  });

  // Whether the tasks for what's asked now are still on their way.
  const pending = browsing
    ? open.isLoading || latelyTasks.some((result) => result.isLoading)
    : tasksWanted &&
      (debounced !== query || found.isPlaceholderData || (found.isPending && !found.isError));

  const taskItem = (task: Task): Item => {
    const Icon =
      task.statusCategory === "done"
        ? IconCircleCheckFilled
        : task.statusCategory === "cancelled"
          ? IconCircleXFilled
          : IconCircle;
    return {
      value: `task-${task.id}`,
      icon: <Icon size={20} data-closed={isClosedCategory(task.statusCategory) || undefined} />,
      label: taskLabel(task.id, task.title),
      description: [task.clientName, task.projectName, statuses.label(task.status)]
        .filter(Boolean)
        .join(" · "),
      rank: FOUND,
      run: () => openTask(task.id),
    };
  };

  let tasks: Item[] = [];
  if (browsing) {
    if (!pending) {
      const recent = latelyTasks.map((result) => result.data).filter((task) => task !== undefined);
      const others = (open.data?.items ?? []).filter(
        (task) => task.id !== openTaskId && !recent.some((each) => each.id === task.id),
      );
      tasks = [...recent, ...others].slice(0, TASKS_SHOWN).map(taskItem);
    }
  } else if (typing) {
    // The last answer stays listed while the next is on its way; Enter waits for it (Bar).
    // Open ones first, so Enter doesn't open a finished task when an open one matches too.
    const matches = (found.data?.items ?? [])
      .toSorted(
        (a, b) =>
          Number(isClosedCategory(a.statusCategory)) - Number(isClosedCategory(b.statusCategory)),
      )
      .slice(0, TASKS_SHOWN);
    tasks = [
      ...matches.map(taskItem),
      ...(isNewTask
        ? []
        : [
            {
              value: "new-task-titled",
              icon: <IconPlus size={20} stroke={1.6} />,
              label: `New task "${query}"`,
              rank: NEW_TASK,
              run: () => openNewTask({ title: query }),
            },
          ]),
      {
        value: "show-all",
        icon: <IconList size={20} stroke={1.6} />,
        label: "Show all matches on the Tasks page",
        rank: SHOW_ALL,
        run: () => void navigate(`/tasks?${new URLSearchParams({ view: "all", q: query })}`),
      },
    ];
  }

  /** Those matching what's typed; with nothing typed all of them, the ones opened lately first. */
  function byName<T extends { id: number; name: string }>(all: T[], type: Opened["type"]): T[] {
    if (typing) return all.filter((item) => matchesAll(item.name, words)).slice(0, NAMES_SHOWN);
    const recency = (id: number) => {
      const at = lately.findIndex((item) => item.type === type && item.id === id);
      return at < 0 ? lately.length : at;
    };
    return all.toSorted((a, b) => recency(a.id) - recency(b.id) || a.name.localeCompare(b.name));
  }
  const clientItems: Item[] = byName(clients.data ?? [], "client").map((client) => ({
    value: `client-${client.id}`,
    label: client.name,
    rank: FOUND,
    run: () => void navigate(`/clients/${client.id}`),
  }));
  const projectItems: Item[] = byName(projects.data ?? [], "project").map((project) => ({
    value: `project-${project.id}`,
    label: project.name,
    description: clients.data?.find((client) => client.id === project.clientId)?.name,
    rank: FOUND,
    run: () => void navigate(`/projects/${project.id}`),
  }));

  const keys = (combo: string | null) => (combo ? comboParts(combo).join("+") : undefined);
  // The terminal's button says whether the module is on and the terminal can run here.
  const terminal = document.querySelector<HTMLButtonElement>("[data-open-terminal]:not(:disabled)");
  const pageItems: Item[] = [
    ...[...NAV_ITEMS, SETTINGS_ITEM].map((page) => ({
      value: page.to,
      icon: <page.icon size={20} stroke={1.6} />,
      label: page.label,
      run: () => void navigate(page.to),
    })),
    ...(isNewTask
      ? []
      : [
          {
            value: "new-task",
            icon: <IconPlus size={20} stroke={1.6} />,
            label: "New task",
            description: keys(bindings.newTask),
            // As the page's own button would, with its defaults.
            run: () => void runShortcut("newTask"),
          },
        ]),
    ...(terminal
      ? [
          {
            value: "terminal",
            icon: <IconTerminal2 size={20} stroke={1.6} />,
            label: "Open the terminal",
            run: () => terminal.click(),
          },
        ]
      : []),
    {
      value: "scheme",
      icon:
        scheme === "dark" ? (
          <IconSun size={20} stroke={1.6} />
        ) : (
          <IconMoon size={20} stroke={1.6} />
        ),
      label: `Switch to ${scheme === "dark" ? "light" : "dark"}`,
      run: () => setColorScheme(scheme === "dark" ? "light" : "dark"),
    },
    {
      value: "shortcuts",
      icon: <IconKeyboard size={20} stroke={1.6} />,
      label: "Keyboard shortcuts",
      description: keys(bindings.shortcutList),
      run: () => setOverlay("shortcutList"),
    },
  ]
    .filter((item) => matchesAll(item.label, words))
    .map((item) => ({ ...item, rank: FOUND }));

  const layers: Layer[] = [
    { value: "tasks", label: "Tasks", icon: navIcon("/tasks"), items: tasks },
    { value: "clients", label: "Clients", icon: navIcon("/clients"), items: clientItems },
    {
      value: "projects",
      label: "Projects",
      icon: <IconFolder size={20} stroke={1.6} />,
      items: projectItems,
    },
    {
      value: "pages",
      label: "Pages",
      icon: <IconLayoutGrid size={20} stroke={1.6} />,
      items: pageItems,
    },
  ];
  return { layers, pending };
}
