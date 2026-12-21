import { AppShell, Box, Burger, Group, NavLink, Text, Title } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import {
  IconChartBar,
  IconCalendarStats,
  IconChecklist,
  IconSettings,
  IconSun,
  IconUsers,
  type Icon,
} from "@tabler/icons-react";
import { Link, Outlet, useLocation } from "react-router";
import { AlertWatcher } from "../alerts/AlertWatcher";
import { MorningSummary } from "../alerts/MorningSummary";
import { DockedTaskPanel } from "../components/tasks/DockedTaskPanel";
import { TaskDrawer } from "../components/tasks/TaskDrawer";
import { useOpenTask } from "../components/tasks/useOpenTask";
import { useTaskPanelDock } from "../components/tasks/useTaskPanelDock";
import { ApiStatus } from "./ApiStatus";
import { ColorSchemeToggle } from "./ColorSchemeToggle";
import { TerminalButton } from "../terminal/TerminalButton";
import { NotificationBell } from "./NotificationBell";

interface NavItem {
  to: string;
  label: string;
  icon: Icon;
  /** Other pages that belong to this item, so it stays highlighted there. */
  alsoActiveOn?: string[];
}

const NAV_ITEMS: NavItem[] = [
  { to: "/my-day", label: "My day", icon: IconSun },
  { to: "/tasks", label: "Tasks", icon: IconChecklist },
  { to: "/clients", label: "Clients", icon: IconUsers, alsoActiveOn: ["/projects"] },
  { to: "/dashboard", label: "Dashboard", icon: IconChartBar },
  { to: "/review", label: "Review", icon: IconCalendarStats },
];

/** The widest a page's content gets, on every page. */
const PAGE_MAX_WIDTH = 1200;

const isActive = (item: NavItem, pathname: string) =>
  [item.to, ...(item.alsoActiveOn ?? [])].some((path) => pathname.startsWith(path));

/** The frame around every page: top bar, side navigation, and the page itself. */
export function AppLayout() {
  const [navOpened, nav] = useDisclosure();
  const { pathname } = useLocation();
  const { openTaskId, isNewTask } = useOpenTask();
  const panel = useTaskPanelDock();
  const panelDocked = panel.docked && (openTaskId !== null || isNewTask);

  return (
    <AppShell
      header={{ height: 56 }}
      navbar={{ width: 220, breakpoint: "sm", collapsed: { mobile: !navOpened } }}
      // The task panel beside the page, on wide windows. AppShell makes room for it.
      aside={{
        width: panel.width,
        breakpoint: "sm",
        collapsed: { desktop: !panelDocked, mobile: true },
      }}
      resize={panel.resize}
      padding="md"
    >
      <AppShell.Header>
        <Group h="100%" px="md" justify="space-between" wrap="nowrap">
          <Group gap="sm" wrap="nowrap">
            <Burger
              opened={navOpened}
              onClick={nav.toggle}
              hiddenFrom="sm"
              size="sm"
              aria-label="Toggle navigation"
            />
            <Title order={4}>Work Hub</Title>
          </Group>
          <Group gap="sm" wrap="nowrap">
            <ApiStatus />
            {/* On a phone the top bar keeps one line: the colour scheme switch moves into the menu,
                and the terminal, which needs a keyboard, stays on larger screens. */}
            <Group gap="sm" wrap="nowrap" visibleFrom="sm">
              <ColorSchemeToggle />
              <TerminalButton />
            </Group>
            <NotificationBell />
          </Group>
        </Group>
      </AppShell.Header>

      <AppShell.Navbar p="xs">
        <AppShell.Section grow>
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              component={Link}
              to={item.to}
              label={item.label}
              leftSection={<item.icon size={18} stroke={1.6} />}
              active={isActive(item, pathname)}
              onClick={nav.close}
            />
          ))}
        </AppShell.Section>
        <AppShell.Section>
          <NavLink
            component={Link}
            to="/settings"
            label="Settings"
            leftSection={<IconSettings size={18} stroke={1.6} />}
            active={pathname.startsWith("/settings")}
            onClick={nav.close}
          />
          <Group hiddenFrom="sm" px="sm" py="xs" gap="sm">
            <ColorSchemeToggle />
            <Text size="sm">Light or dark</Text>
          </Group>
        </AppShell.Section>
      </AppShell.Navbar>

      <AppShell.Main>
        {/* Every page has the same width, so moving between them doesn't shift the content. */}
        <Box maw={PAGE_MAX_WIDTH}>
          <Outlet />
        </Box>
      </AppShell.Main>

      {/* The task panel. It opens on any page when the address has ?task=12: beside the page on a
          wide window, over it on a narrower one. */}
      <DockedTaskPanel docked={panel.docked} />
      {!panel.docked && <TaskDrawer />}
      {/* Pops up alerts when their time comes, and puts the number of tasks due in the tab title. */}
      <AlertWatcher />
      {/* Once a day, the first time the app is opened: what is due, overdue, stuck or still timed. */}
      <MorningSummary />
    </AppShell>
  );
}
