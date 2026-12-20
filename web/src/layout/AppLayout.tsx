import { AppShell, Box, Burger, Group, NavLink, Text, Title } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import {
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

/** The widest a page's content gets, on every page. */
const PAGE_MAX_WIDTH = 1200;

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

      {/* The task side panel. It opens on any page when the address has ?task=12. */}
      <TaskDrawer />
      {/* Pops up alerts when their time comes, and puts the number of tasks due in the tab title. */}
      <AlertWatcher />
    </AppShell>
  );
}
