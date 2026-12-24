import { AppShell, Box, CloseButton, Group } from "@mantine/core";
import { useWindowEvent } from "@mantine/hooks";
import { useEffect, useRef, useState } from "react";
import { TaskPanelBody, TaskPanelTitle } from "./TaskDrawer";
import { SEND_WINDOW } from "./sendWindow";
import { useCloseOnOutsideClick } from "./useCloseOnOutsideClick";
import { useOpenTask } from "./useOpenTask";

/** Escape in these is theirs (a field, a menu, a dialog), so it doesn't close the panel. */
const KEEPS_ESCAPE = [
  "input",
  "textarea",
  "select",
  "[contenteditable='true']",
  "[data-mantine-stop-propagation]",
  "[role='dialog']",
  "[role='menu']",
  "[role='listbox']",
  ".mantine-Popover-dropdown",
].join(", ");

/**
 * The task panel beside the page, on wide windows (see useShellPanels). Unlike the drawer it
 * doesn't cover the page: the list stays usable, and clicking another task shows that one here.
 * The ×, Escape, a click on the empty page or on the open
 * task in the list closes it, and the page takes the whole width again.
 *
 * It's AppShell's aside, so AppShell makes room for it and gives it the edge to drag.
 */
export function DockedTaskPanel({ docked }: { docked: boolean }) {
  const { openTaskId, isNewTask, closeTask } = useOpenTask();
  const open = docked && (openTaskId !== null || isNewTask);
  const panelRef = useRef<HTMLElement>(null);

  // What the panel shows. It keeps the last task while it slides away, and lets go of it once
  // it's gone (onTransitionEnd), so a closed panel holds nothing.
  const [shown, setShown] = useState<{ taskId: number | null; isNewTask: boolean } | null>(null);
  if (open && (shown?.taskId !== openTaskId || shown.isNewTask !== isNewTask))
    setShown({ taskId: openTaskId, isNewTask });

  // The New task form starts in its title, as it does in the drawer.
  useEffect(() => {
    if (open && isNewTask)
      panelRef.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
  }, [open, isNewTask]);

  // Not the New task form: what's typed there would be lost.
  useCloseOnOutsideClick(open && !isNewTask, closeTask);

  useWindowEvent("keydown", (event) => {
    if (!open || event.key !== "Escape" || event.defaultPrevented) return;
    if (event.target instanceof Element && event.target.closest(KEEPS_ESCAPE)) return;
    // A menu, picker or dialog that's open closes first, with this same Escape. (Some stay in the
    // page while closed, hidden, so only the ones on screen count.)
    const layers = document.querySelectorAll(
      `.mantine-Popover-dropdown, [aria-modal='true'], ${SEND_WINDOW}`,
    );
    if (Array.from(layers).some((layer) => layer.getClientRects().length > 0)) return;
    closeTask();
  });

  return (
    <AppShell.Aside
      ref={panelRef}
      mod={{ open }}
      // A closed panel is off screen: keep Tab and screen readers out of it.
      inert={!open}
      aria-label="Task panel"
      data-task-panel
      onTransitionEnd={(event) => {
        if (event.target === event.currentTarget && !open) setShown(null);
      }}
    >
      {shown && (
        <>
          <Group p="lg" pb="md" gap={0} align="flex-start" wrap="nowrap" style={{ flexShrink: 0 }}>
            <TaskPanelTitle taskId={shown.taskId} isNewTask={shown.isNewTask} closing={!open} />
            <CloseButton aria-label="Close the task panel" onClick={() => closeTask()} size="md" />
          </Group>
          <Box px="lg" pb="lg" style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
            <TaskPanelBody taskId={shown.taskId} isNewTask={shown.isNewTask} closing={!open} />
          </Box>
        </>
      )}
    </AppShell.Aside>
  );
}
