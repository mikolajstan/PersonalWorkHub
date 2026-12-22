/**
 * Everything a key can do, with the keys it starts with (null: none). They can be changed in
 * Settings. "Ctrl" is the Ctrl key on a Mac too, as the browser has Cmd+Shift+T and Cmd+1
 * (see keys.ts).
 */
export const SHORTCUT_ACTIONS = {
  commandBar: { keys: "Mod+/", label: "Open the search bar" },
  newTask: { keys: "Shift+T", label: "New task" },
  search: { keys: "/", label: "Search tasks" },
  shortcutList: { keys: "Shift+/", label: "Show the keyboard shortcuts" },
  // The pages, named as in the side menu; layout/navItems.ts says where each one goes.
  goMyDay: { keys: null, label: "My day" },
  goTasks: { keys: "Ctrl+Shift+T", label: "Tasks" },
  goClients: { keys: "Ctrl+Shift+C", label: "Clients" },
  goDashboard: { keys: null, label: "Dashboard" },
  goReview: { keys: null, label: "Review" },
  goSettings: { keys: null, label: "Settings" },
  nextTask: { keys: "ArrowDown", label: "Next task" },
  previousTask: { keys: "ArrowUp", label: "Previous task" },
  taskStatus: { keys: "Shift+C", label: "Change its status" },
  taskTimer: { keys: "Shift+S", label: "Start or stop its timer" },
  taskMyDay: { keys: "Shift+M", label: "Put it on My day, or take it off" },
  // Only while the search bar is open, which handles them itself (CommandBar).
  barTasks: { keys: "Ctrl+1", label: "Look only in tasks" },
  barClients: { keys: "Ctrl+2", label: "Look only in clients" },
  barProjects: { keys: "Ctrl+3", label: "Look only in projects" },
  barPages: { keys: "Ctrl+4", label: "Look only in pages" },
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
    title: "Go to a page",
    actions: ["goMyDay", "goTasks", "goClients", "goDashboard", "goReview", "goSettings"],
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
  {
    title: "In the search bar",
    actions: ["barTasks", "barClients", "barProjects", "barPages"],
  },
];
