import {
  IconChartBar,
  IconCalendarStats,
  IconChecklist,
  IconSettings,
  IconSun,
  IconUsers,
  type Icon,
} from "@tabler/icons-react";

export interface NavItem {
  to: string;
  label: string;
  icon: Icon;
  /** Other pages that belong to this item, so it stays highlighted there. */
  alsoActiveOn?: string[];
}

/** The pages of the side menu, also offered by the command bar. */
export const NAV_ITEMS: NavItem[] = [
  { to: "/my-day", label: "My day", icon: IconSun },
  { to: "/tasks", label: "Tasks", icon: IconChecklist },
  { to: "/clients", label: "Clients", icon: IconUsers, alsoActiveOn: ["/projects"] },
  { to: "/dashboard", label: "Dashboard", icon: IconChartBar },
  { to: "/review", label: "Review", icon: IconCalendarStats },
];

/** Settings sits apart, at the bottom of the menu. */
export const SETTINGS_ITEM: NavItem = { to: "/settings", label: "Settings", icon: IconSettings };
