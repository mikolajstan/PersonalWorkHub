import { useAppShellResize, type AppShellResizeController } from "@mantine/core";
import { useLocalStorage, useWindowEvent } from "@mantine/hooks";
import { useState } from "react";

/** From this window width on, the task panel sits beside the page instead of over it. */
export const DOCK_FROM = 1400;
/** The narrowest the page beside the task panel may get. */
const PAGE_MIN_WIDTH = 520;
/** The panel's width: where it starts, and how far it can be dragged. */
const PANEL_DEFAULT = 560;
const PANEL_MIN = 420;
const PANEL_MAX = 900;
/** The same for the side menu. */
const NAVBAR_DEFAULT = 220;
const NAVBAR_MIN = 180;
const NAVBAR_MAX = 360;
/** The collapsed menu: a thin strip with the icons only. */
const NAVBAR_COMPACT = 64;

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/** A width remembered in this browser; null until it's been dragged. */
const useSavedWidth = (key: string) =>
  useLocalStorage<number | null>({ key, defaultValue: null, getInitialValueInEffect: false });

/**
 * The two parts of the frame that can be changed: the side menu, which can be collapsed to its
 * icons or dragged wider or narrower, and the task panel. On a wide window (from 1,400 px) the panel is docked: it
 * sits beside the page, which stays usable, and its left edge can be dragged; on narrower windows
 * it's a drawer over the page. What was chosen is remembered in this browser (localStorage), and
 * a double-click on a dragged edge goes back to the usual width.
 *
 * The dragging is Mantine's own AppShell resizing (`useAppShellResize`). This hook adds the
 * remembered widths, and keeps the panel narrow enough for the page beside it when the window
 * gets smaller or the menu wider.
 */
export function useShellPanels() {
  const [windowWidth, setWindowWidth] = useState(() => window.innerWidth);
  useWindowEvent("resize", () => setWindowWidth(window.innerWidth));

  const [savedPanel, setSavedPanel, forgetPanel] = useSavedWidth("workhub.taskPanelWidth");
  const [savedNavbar, setSavedNavbar, forgetNavbar] = useSavedWidth("workhub.navbarWidth");
  const [navbarCollapsed, setNavbarCollapsed] = useLocalStorage({
    key: "workhub.navbarCollapsed",
    defaultValue: false,
    getInitialValueInEffect: false,
  });

  const navbarWidth = (size: number | undefined) =>
    clamp(size ?? NAVBAR_DEFAULT, NAVBAR_MIN, NAVBAR_MAX);
  const panelMax = (navbar: number) =>
    clamp(
      windowWidth - (navbarCollapsed ? NAVBAR_COMPACT : navbar) - PAGE_MIN_WIDTH,
      PANEL_MIN,
      PANEL_MAX,
    );

  const shell = useAppShellResize({
    // No edge to drag on the thin menu.
    navbar: navbarCollapsed
      ? undefined
      : { min: NAVBAR_MIN, max: NAVBAR_MAX, label: "Drag to change the side menu's width" },
    aside: {
      min: PANEL_MIN,
      max: panelMax(navbarWidth(savedNavbar ?? undefined)),
      label: "Drag to change the task panel's width",
    },
    initialSizes: {
      ...(savedNavbar === null ? {} : { navbar: savedNavbar }),
      ...(savedPanel === null ? {} : { aside: savedPanel }),
    },
    // Each edge reports every size, so only one that changed is saved: otherwise dragging the
    // menu would also remember a panel width nobody dragged.
    onResizeEnd: ({ navbar, aside }) => {
      if (navbar !== undefined && Math.round(navbar) !== (savedNavbar ?? NAVBAR_DEFAULT))
        setSavedNavbar(Math.round(navbar));
      if (aside !== undefined && Math.round(aside) !== (savedPanel ?? PANEL_DEFAULT))
        setSavedPanel(Math.round(aside));
    },
  });
  const navbar = navbarWidth(shell.navbar.size);
  const width = clamp(shell.aside.size ?? PANEL_DEFAULT, PANEL_MIN, panelMax(navbar));

  // What AppShell gets: the widths above in place of the dragged ones, which may be wider than
  // this window allows now, and a reset (the double-click) that also forgets the saved width.
  const resize: AppShellResizeController = {
    ...shell,
    // Collapsed, the menu's own width goes to AppShell instead of the dragged one.
    sizes: { ...shell.sizes, navbar: navbarCollapsed ? undefined : navbar, aside: width },
    navbar: {
      ...shell.navbar,
      size: navbar,
      reset: () => {
        shell.navbar.reset();
        forgetNavbar();
      },
    },
    aside: {
      ...shell.aside,
      size: width,
      reset: () => {
        shell.aside.reset();
        forgetPanel();
      },
    },
  };

  return {
    docked: windowWidth >= DOCK_FROM,
    width,
    navbarWidth: navbarCollapsed ? NAVBAR_COMPACT : navbar,
    navbarCollapsed,
    toggleNavbar: () => setNavbarCollapsed((collapsed) => !collapsed),
    resize,
  };
}
