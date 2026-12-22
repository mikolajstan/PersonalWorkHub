import { useWindowEvent } from "@mantine/hooks";
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useOpenTask } from "../components/tasks/useOpenTask";
import { NAV_ITEMS, SETTINGS_ITEM, type NavItem } from "../layout/navItems";
import { SHORTCUT_IDS, type ShortcutId } from "./actions";
import { getBindings } from "./bindings";
import { FOLD_SECTIONS, startFoldChord } from "./foldKeys";
import { comboKey, eventCombo, typedCharacter } from "./keys";
import { isTaskDrawer, layersOnScreen } from "./layers";
import { getOverlay, setOverlay, useOverlay } from "./overlays";
import { recordOpened } from "./recent";
import { runShortcut, useShortcut } from "./registry";
import { moveHighlight } from "./rows";
import { askForSearchFocus } from "./searchFocus";
import { ShortcutList } from "./ShortcutList";
import { pressTaskButton } from "./taskButtons";

// The command bar loads apart from the app's main script, soon after the app starts.
const loadCommandBar = () => import("./CommandBar");
const CommandBar = lazy(loadCommandBar);

/** Where typing and arrow keys belong to the control, not to the app. */
const TEXT_FIELD =
  "input:not([type='radio'], [type='checkbox'], [type='button'], [type='submit'], [type='reset'], [type='file'], [type='color'], [type='range'])";
const OWN_KEYS = [
  TEXT_FIELD,
  "textarea",
  "select",
  "[contenteditable]:not([contenteditable='false'])",
  ...["listbox", "menu", "option", "menuitem", "slider", "combobox"].map(
    (role) => `[role='${role}']`,
  ),
].join(", ");

/** Whether the focused control needs the key itself. */
function controlNeeds(keys: string, target: Element) {
  const arrow = comboKey(keys).startsWith("Arrow");
  // No letters are typed in a range input or a read-only field (a Select with no search),
  // so only the arrows are theirs.
  if (target.matches("input[type='range']") || target.matches(`${TEXT_FIELD}[readonly]`)) {
    return arrow;
  }
  // Radios, checkboxes, buttons and tabs don't match: the app's keys work on them.
  return target.closest(OWN_KEYS) !== null;
}

/** What still works over the task drawer of a narrow window. */
const OVER_DRAWER: ShortcutId[] = [
  "commandBar",
  "taskStatus",
  "taskTimer",
  "taskMyDay",
  "shortcutList",
  ...(Object.keys(FOLD_SECTIONS) as ShortcutId[]),
];

/** How long the arrows rest before the panel shows the highlighted task. */
const FOLLOW_DELAY = 150;

/** Whether the key is one of the app's to act on, where focus is and with what's on screen. */
function allowed(id: ShortcutId | "enter", keys: string, target: Element | null): boolean {
  // While typing only Cmd and Ctrl combinations work; Option or Alt ones type letters.
  const whileTyping = /^(Mod|Ctrl)\+/.test(keys) && !/(^|\+)Alt\+/.test(keys);
  // From the box that searches the list, the down arrow goes on into the list.
  const intoList =
    id === "nextTask" && keys === "ArrowDown" && target?.matches("[data-list-search]");
  if (!whileTyping && !intoList && target && controlNeeds(keys, target)) return false;
  if (id === "commandBar" && getOverlay() === "commandBar") return true;
  const layers = layersOnScreen();
  if (layers.length === 0) return true;
  return id !== "enter" && OVER_DRAWER.includes(id) && layers.every(isTaskDrawer);
}

/** An action that goes to a page, as a click on it in the side menu does. */
function PageShortcut({ page, formOpen }: { page: NavItem; formOpen: boolean }) {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  useShortcut(
    page.shortcut,
    () => {
      // Leaving the page would drop the New task form, and what's typed in it.
      if (formOpen) return false;
      // A click takes the focus from a field, which is when text edited in place is saved.
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      void navigate(page.to, { replace: pathname === page.to && !search });
    },
    { fallback: true },
  );
  return null;
}

/**
 * The keyboard shortcuts of the whole app: the one key listener, what the actions do where no
 * page says otherwise, and the pop-ups they open.
 */
export function AppShortcuts({ docked }: { docked: boolean }) {
  const { openTaskId, isNewTask, openTask, openNewTask } = useOpenTask();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const overlay = useOverlay();
  const [barLoaded, setBarLoaded] = useState(false);
  if (overlay === "commandBar" && !barLoaded) setBarLoaded(true);

  useEffect(() => {
    void loadCommandBar();
  }, []);

  // What was opened lately, for the command bar.
  useEffect(() => {
    if (openTaskId !== null) recordOpened({ type: "task", id: openTaskId });
  }, [openTaskId]);
  useEffect(() => {
    const [, page, id] = /^\/(clients|projects)\/(\d+)$/.exec(pathname) ?? [];
    if (id) recordOpened({ type: page === "clients" ? "client" : "project", id: Number(id) });
  }, [pathname]);

  // The latest openTask, for the delayed one: it builds on the address of its render.
  // In a layout effect, like the handlers in useShortcut.
  const open = useRef(openTask);
  useLayoutEffect(() => {
    open.current = openTask;
  });
  const follow = useRef<ReturnType<typeof setTimeout>>(undefined);

  // A click says what to show itself (Enter on a row clicks too): the highlight's turn is over.
  useWindowEvent("click", () => clearTimeout(follow.current), true);

  function arrow(step: 1 | -1) {
    // In the docked panel the arrows scroll it.
    if (document.activeElement?.closest("[data-task-panel]")) return false;
    const id = moveHighlight(step, openTaskId);
    if (id === null) return false;
    clearTimeout(follow.current);
    // A panel beside the page follows the highlight, once the arrows rest.
    if (docked && openTaskId !== null) {
      const page = location.pathname;
      follow.current = setTimeout(() => {
        const shown = new URLSearchParams(location.search).get("task");
        // Not if it was closed, or the New task form or another page came up meanwhile.
        if (location.pathname !== page || !shown || shown === "new") return;
        if (shown !== String(id)) open.current(id, { replace: true });
      }, FOLLOW_DELAY);
    }
  }

  const fallback = { fallback: true };
  useShortcut("commandBar", () => setOverlay(getOverlay() ? null : "commandBar"), fallback);
  useShortcut("shortcutList", () => setOverlay("shortcutList"), fallback);
  useShortcut("newTask", () => (isNewTask ? false : openNewTask()), fallback);
  useShortcut(
    "search",
    () => {
      // Leaving the page would drop the New task form, and what's typed in it.
      if (isNewTask) return false;
      askForSearchFocus();
      void navigate("/tasks");
    },
    fallback,
  );
  useShortcut("nextTask", () => arrow(1), fallback);
  useShortcut("previousTask", () => arrow(-1), fallback);
  useShortcut("taskStatus", () => pressTaskButton("status", openTaskId), fallback);
  useShortcut("taskTimer", () => pressTaskButton("timer", openTaskId), fallback);
  useShortcut("taskMyDay", () => pressTaskButton("myDay", openTaskId), fallback);

  useWindowEvent("keydown", (event) => {
    if (event.defaultPrevented || event.isComposing) return;
    // A row picked up to reorder it: the keys are dnd-kit's until it's dropped.
    if (document.querySelector("[data-task-row][aria-pressed='true']")) return;
    const keys = eventCombo(event);
    if (!keys) return;
    const target = event.target instanceof HTMLElement ? event.target : null;

    // Enter on the highlighted row is a click on its title.
    if (keys === "Enter") {
      if (event.repeat || !target?.matches("[data-task-row]") || !allowed("enter", keys, target))
        return;
      target.querySelector<HTMLElement>("[data-task-title]")?.click();
      event.preventDefault();
      return;
    }

    const bindings = getBindings();
    const bound = (combo: string) => SHORTCUT_IDS.find((action) => bindings[action] === combo);
    const combo = bound(keys) ? keys : (typedCharacter(event) ?? keys);
    // Enter and Escape keep their own jobs, whatever the storage says.
    const id = ["Enter", "Escape", "Tab", "Space"].includes(comboKey(combo))
      ? undefined
      : bound(combo);
    if (!id) return;
    if (event.repeat && id !== "nextTask" && id !== "previousTask") return;
    if (!allowed(id, combo, target)) return;
    const section = FOLD_SECTIONS[id];
    if (section ? startFoldChord(section, event.code) : runShortcut(id)) event.preventDefault();
  });

  return (
    <>
      {[...NAV_ITEMS, SETTINGS_ITEM].map((page) => (
        <PageShortcut key={page.to} page={page} formOpen={isNewTask} />
      ))}
      <ShortcutList opened={overlay === "shortcutList"} onClose={() => setOverlay(null)} />
      {barLoaded && (
        <Suspense fallback={null}>
          <CommandBar
            opened={overlay === "commandBar"}
            // Unless the bar gave way to the list of shortcuts.
            onClose={() => getOverlay() === "commandBar" && setOverlay(null)}
          />
        </Suspense>
      )}
    </>
  );
}
