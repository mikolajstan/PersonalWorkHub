/** Everything a key can do, with the keys it starts with. They can be changed in Settings. */
export const SHORTCUT_ACTIONS = {
  commandBar: { keys: "Mod+K", label: "Go to a task, client or page" },
  newTask: { keys: "Shift+T", label: "New task" },
  search: { keys: "/", label: "Search tasks" },
  shortcutList: { keys: "Shift+/", label: "Show the keyboard shortcuts" },
  nextTask: { keys: "ArrowDown", label: "Next task" },
  previousTask: { keys: "ArrowUp", label: "Previous task" },
  taskStatus: { keys: "Shift+C", label: "Change its status" },
  taskTimer: { keys: "Shift+S", label: "Start or stop its timer" },
  taskMyDay: { keys: "Shift+M", label: "Put it on My day, or take it off" },
} as const;

export type ShortcutId = keyof typeof SHORTCUT_ACTIONS;

export const SHORTCUT_IDS = Object.keys(SHORTCUT_ACTIONS) as ShortcutId[];

/** A key with a job of its own: listed, but not changeable. */
export interface FixedShortcut {
  keys: string;
  label: string;
}

/** How the shortcuts are listed, in Settings and in the pop-up. */
export const SHORTCUT_GROUPS: {
  title: string;
  actions: ShortcutId[];
  fixed?: FixedShortcut[];
}[] = [
  {
    title: "Anywhere",
    actions: ["commandBar", "newTask", "search", "shortcutList"],
    fixed: [{ keys: "Escape", label: "Close the panel or pop-up, or leave the search" }],
  },
  {
    title: "In a list of tasks",
    actions: ["nextTask", "previousTask"],
    fixed: [{ keys: "Enter", label: "Open the highlighted task" }],
  },
  {
    title: "On the highlighted task, or the open one",
    actions: ["taskStatus", "taskTimer", "taskMyDay"],
  },
];
