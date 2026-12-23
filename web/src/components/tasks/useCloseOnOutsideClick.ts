import { useEffect, useRef } from "react";
import { layersOnScreen } from "../../shortcuts/layers";

/** The frame's parts beside the panel. Pop-ups, menus and the terminal aren't inside them. */
const PAGE = ".mantine-AppShell-main, .mantine-AppShell-navbar, .mantine-AppShell-header";

/** Things a click does something with. */
const CONTROLS =
  "a, button, input, textarea, select, label, summary, [contenteditable='true'], " +
  "[role='button'], [role='tab'], [role='separator'], [data-task-row]";

/** Whether a press here is on empty page: nothing that would do something of its own. */
function isEmptySpace(target: EventTarget | null) {
  if (!(target instanceof Element)) return false;
  if (target === document.body || target === document.documentElement) return true;
  if (!target.closest(PAGE) || target.closest(CONTROLS)) return false;
  // Anything else that can be clicked, such as a card that opens a task, shows a pointer.
  return getComputedStyle(target).cursor !== "pointer";
}

/**
 * Closes the task panel on a click on the page beside it, away from anything clickable, so the
 * list stays usable. Not when the click only closes a menu, or ends a text selection.
 */
export function useCloseOnOutsideClick(active: boolean, close: () => void) {
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });

  useEffect(() => {
    if (!active) return;
    // Decided at the press: by the click, a menu has closed and the page may have changed.
    let outside = false;
    const press = (event: PointerEvent) => {
      outside = event.button === 0 && layersOnScreen().length === 0 && isEmptySpace(event.target);
    };
    const click = () => {
      if (outside && !window.getSelection()?.toString()) closeRef.current();
      outside = false;
    };
    window.addEventListener("pointerdown", press, true);
    window.addEventListener("click", click);
    return () => {
      window.removeEventListener("pointerdown", press, true);
      window.removeEventListener("click", click);
    };
  }, [active]);
}
