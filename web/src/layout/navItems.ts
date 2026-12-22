import {
  IconChartBar,
  IconCalendarStats,
  IconChecklist,
  IconSettings,
  IconSun,
  IconUsers,
  type Icon,
} from "@tabler/icons-react";
import type { ShortcutId } from "../shortcuts/actions";

export interface NavItem {
  to: string;
  label: string;
  icon: Icon;
  /** The keyboard shortcut that goes here (shortcuts/actions.ts). */
  shortcut: ShortcutId;
  /** Other pages that belong to this item, so it stays highlighted there. */
  alsoActiveOn?: string[];
}

/** The pages of the side menu, also offered by the command bar. */
export const NAV_ITEMS: NavItem[] = [
  { to: "/my-day", label: "My day", icon: IconSun, shortcut: "goMyDay" },
  { to: "/tasks", label: "Tasks", icon: IconChecklist, shortcut: "goTasks" },
  {
    to: "/clients",
    label: "Clients",
    icon: IconUsers,
    shortcut: "goClients",
    alsoActiveOn: ["/projects"],
  },
  { to: "/dashboard", label: "Dashboard", icon: IconChartBar, shortcut: "goDashboard" },
  { to: "/review", label: "Review", icon: IconCalendarStats, shortcut: "goReview" },
];

/** Settings sits apart, at the bottom of the menu. */
export const SETTINGS_ITEM: NavItem = {
  to: "/settings",
  label: "Settings",
  icon: IconSettings,
  shortcut: "goSettings",
};
