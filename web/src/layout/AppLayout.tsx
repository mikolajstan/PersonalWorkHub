import { AppShell, Burger, Group, NavLink, Title } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import {
  IconApi,
  IconChartBar,
  IconChecklist,
  IconSettings,
  IconUsers,
  type Icon,
} from "@tabler/icons-react";
import { Link, Outlet, useLocation } from "react-router";
import { AlertWatcher } from "../alerts/AlertWatcher";
import { TaskDrawer } from "../components/tasks/TaskDrawer";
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
  { to: "/tasks", label: "Tasks", icon: IconChecklist },
  { to: "/clients", label: "Clients", icon: IconUsers, alsoActiveOn: ["/projects"] },
  { to: "/dashboard", label: "Dashboard", icon: IconChartBar },
];

const isActive = (item: NavItem, pathname: string) =>
  [item.to, ...(item.alsoActiveOn ?? [])].some((path) => pathname.startsWith(path));

/** The frame around every page: top bar, side navigation, and the page itself. */
export function AppLayout() {
  const [navOpened, nav] = useDisclosure();
  const { pathname } = useLocation();

  return (
    <AppShell
      header={{ height: 56 }}
      navbar={{ width: 220, breakpoint: "sm", collapsed: { mobile: !navOpened } }}
      padding="md"
    >
      <AppShell.Header>
        <Group h="100%" px="md" justify="space-between">
          <Group gap="sm">
            <Burger
              opened={navOpened}
              onClick={nav.toggle}
              hiddenFrom="sm"
              size="sm"
              aria-label="Toggle navigation"
            />
            <Title order={4}>Work Hub</Title>
          </Group>
          <Group gap="sm">
            <ApiStatus />
            <ColorSchemeToggle />
            <TerminalButton />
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
          <NavLink
            href="/api/docs"
            target="_blank"
            label="API docs"
            description="Try the API in your browser"
            leftSection={<IconApi size={18} stroke={1.6} />}
          />
        </AppShell.Section>
      </AppShell.Navbar>

      <AppShell.Main>
        <Outlet />
      </AppShell.Main>

      {/* The task side panel. It opens on any page when the address has ?task=12. */}
      <TaskDrawer />
      {/* Pops up alerts when their time comes, and puts the number of tasks due in the tab title. */}
      <AlertWatcher />
    </AppShell>
  );
}
