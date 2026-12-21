import { useAppShellResize, type AppShellResizeController } from "@mantine/core";
import { useLocalStorage, useWindowEvent } from "@mantine/hooks";
import { useState } from "react";

/** From this window width on, the task panel sits beside the page instead of over it. */
export const DOCK_FROM = 1400;
/** The side menu's width, and the narrowest the page beside the panel may get. */
const NAVBAR_WIDTH = 220;
const PAGE_MIN_WIDTH = 520;
/** The panel's width: where it starts, and how far it can be dragged. */
const PANEL_DEFAULT = 560;
const PANEL_MIN = 420;
const PANEL_MAX = 900;

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/**
 * Where the task panel goes on this window. On a wide window (from 1,400 px) it's docked: it sits
 * beside the page, which stays usable, and its left edge can be dragged to make it wider or
 * narrower. The width is remembered in this browser (localStorage), and a double-click on the
 * edge goes back to the usual width. On narrower windows the panel is a drawer over the page.
 *
 * The dragging is Mantine's own AppShell resizing (`useAppShellResize`). This hook adds the
 * remembered width, and keeps the panel narrow enough for the page beside it when the window
 * gets smaller.
 */
export function useTaskPanelDock() {
  const [windowWidth, setWindowWidth] = useState(() => window.innerWidth);
  useWindowEvent("resize", () => setWindowWidth(window.innerWidth));

  const [savedWidth, setSavedWidth, forgetWidth] = useLocalStorage<number | null>({
    key: "workhub.taskPanelWidth",
    defaultValue: null,
    getInitialValueInEffect: false,
  });

  const max = clamp(windowWidth - NAVBAR_WIDTH - PAGE_MIN_WIDTH, PANEL_MIN, PANEL_MAX);
  const shell = useAppShellResize({
    aside: { min: PANEL_MIN, max, label: "Drag to change the task panel's width" },
    initialSizes: savedWidth === null ? undefined : { aside: savedWidth },
    onResizeEnd: ({ aside }) => {
      if (aside !== undefined) setSavedWidth(Math.round(aside));
    },
  });
  const width = clamp(shell.aside.size ?? PANEL_DEFAULT, PANEL_MIN, max);

  // What AppShell gets: the width above in place of the dragged one, which may be wider than
  // this window allows now, and a reset (the double-click) that also forgets the saved width.
  const resize: AppShellResizeController = {
    ...shell,
    sizes: { ...shell.sizes, aside: width },
    aside: {
      ...shell.aside,
      size: width,
      reset: () => {
        shell.aside.reset();
        forgetWidth();
      },
    },
  };

  return { docked: windowWidth >= DOCK_FROM, width, resize };
}
