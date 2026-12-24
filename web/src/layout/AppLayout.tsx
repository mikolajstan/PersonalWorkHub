import { ActionIcon, AppShell, Box, Burger, Group, Text, Title, Tooltip } from "@mantine/core";
import { useDisclosure, useMediaQuery } from "@mantine/hooks";
import {
  IconLayoutSidebarLeftCollapse,
  IconLayoutSidebarLeftExpand,
  IconSearch,
} from "@tabler/icons-react";
import { Outlet, useLocation } from "react-router";
import { AlertWatcher } from "../alerts/AlertWatcher";
import { MorningSummary } from "../alerts/MorningSummary";
import { DockedTaskPanel } from "../components/tasks/DockedTaskPanel";
import { SendToAgentWindow } from "../components/tasks/SendToAgent";
import { TaskDrawer } from "../components/tasks/TaskDrawer";
import { useOpenTask } from "../components/tasks/useOpenTask";
import { ApiStatus } from "./ApiStatus";
import { ColorSchemeToggle } from "./ColorSchemeToggle";
import { TerminalButton } from "../terminal/TerminalButton";
import { NotificationBell } from "./NotificationBell";
import { SideNavLink } from "./SideNavLink";
import { useShellPanels } from "./useShellPanels";
import { NAV_ITEMS, SETTINGS_ITEM, type NavItem } from "./navItems";
import { AppShortcuts } from "../shortcuts/AppShortcuts";
import { useBindings } from "../shortcuts/bindings";
import { comboParts } from "../shortcuts/keys";
import { setOverlay } from "../shortcuts/overlays";

/** The widest a page's content gets, on every page. */
const PAGE_MAX_WIDTH = 1200;

const isActive = (item: NavItem, pathname: string) =>
  [item.to, ...(item.alsoActiveOn ?? [])].some((path) => pathname.startsWith(path));

/** The frame around every page: top bar, side navigation, and the page itself. */
export function AppLayout() {
  const [navOpened, nav] = useDisclosure();
  const { pathname } = useLocation();
  const { openTaskId, isNewTask } = useOpenTask();
  const panel = useShellPanels();
  // AppShell's "sm" breakpoint.
  const isWide = useMediaQuery("(min-width: 48em)", true, { getInitialValueInEffect: false });
  // The thin menu is for wide screens; on a phone the menu slides in whole.
  const compact = isWide && panel.navbarCollapsed;
  const menuLabel = panel.navbarCollapsed ? "Expand the side menu" : "Collapse the side menu";
  const MenuIcon = panel.navbarCollapsed
    ? IconLayoutSidebarLeftExpand
    : IconLayoutSidebarLeftCollapse;
  const panelDocked = panel.docked && (openTaskId !== null || isNewTask);
  const { commandBar } = useBindings();

  return (
    <AppShell
      header={{ height: 56 }}
      navbar={{
        width: panel.navbarWidth,
        breakpoint: "sm",
        collapsed: { mobile: !navOpened },
      }}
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
            {/* On a wide enough screen the menu is beside the page; this thins it for more room. */}
            <Tooltip label={menuLabel} openDelay={400}>
              <ActionIcon
                variant="subtle"
                color="gray"
                visibleFrom="sm"
                onClick={panel.toggleNavbar}
                aria-label={menuLabel}
              >
                <MenuIcon size={20} stroke={1.6} />
              </ActionIcon>
            </Tooltip>
            <Title order={4}>Work Hub</Title>
          </Group>
          <Group gap="sm" wrap="nowrap">
            <ApiStatus />
            {/* On a phone the top bar keeps one line: the colour scheme switch moves into the menu,
                and the terminal, which needs a keyboard, stays on larger screens. */}
            <Group gap="sm" wrap="nowrap" visibleFrom="sm">
              <Tooltip
                label={commandBar ? `Go to… (${comboParts(commandBar).join("+")})` : "Go to…"}
              >
                <ActionIcon
                  variant="default"
                  size="lg"
                  onClick={() => setOverlay("commandBar")}
                  aria-label="Go to a task, client or page"
                >
                  <IconSearch size={18} />
                </ActionIcon>
              </Tooltip>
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
            <SideNavLink
              key={item.to}
              to={item.to}
              label={item.label}
              icon={item.icon}
              active={isActive(item, pathname)}
              compact={compact}
              onClick={nav.close}
            />
          ))}
        </AppShell.Section>
        <AppShell.Section>
          <SideNavLink
            to={SETTINGS_ITEM.to}
            label={SETTINGS_ITEM.label}
            icon={SETTINGS_ITEM.icon}
            active={pathname.startsWith(SETTINGS_ITEM.to)}
            compact={compact}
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
      <SendToAgentWindow />
      <AppShortcuts docked={panel.docked} />
      {/* Pops up alerts when their time comes, and puts the number of tasks due in the tab title. */}
      <AlertWatcher />
      {/* Once a day, the first time the app is opened: what is due, overdue, stuck or still timed. */}
      <MorningSummary />
    </AppShell>
  );
}
