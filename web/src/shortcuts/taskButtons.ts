// The shortcuts on a task press the button the user sees (marked data-shortcut), so they do
// exactly what a click does, and nothing where there's no button, e.g. a closed task's timer.
import { isTaskDrawer, layersOnScreen } from "./layers";
import { focusOutlined, highlightedRow, listRow } from "./rows";

export type TaskButton = "status" | "timer" | "myDay";

const selector = (kind: TaskButton) => `[data-shortcut="${kind}"]`;

/** The open task's own button in its panel, not one on a subtask's row there. */
const panelButton = (panel: Element, kind: TaskButton) =>
  Array.from(panel.querySelectorAll<HTMLElement>(selector(kind))).find(
    (button) => !button.closest("[data-task-row]"),
  );

/** Presses the button for the highlighted row's task, else the open one. False: there is none. */
export function pressTaskButton(kind: TaskButton, openTaskId: number | null): boolean {
  const row = highlightedRow();
  if (row) {
    const button = row.querySelector<HTMLElement>(selector(kind));
    if (!button) return false;
    button.click();
    returnToRow(row);
    return true;
  }
  if (openTaskId === null) return false;

  const panel = document.querySelector("[data-task-panel]:not([inert])");
  if (panel) {
    const button = panelButton(panel, kind);
    if (button) {
      button.click();
      return true;
    }
    // A folded Time section has no timer button: unfold it, then press.
    const fold = panel.querySelector<HTMLElement>(`[data-unfold="${kind}"][aria-expanded="false"]`);
    if (fold) {
      fold.click();
      requestAnimationFrame(() => panelButton(panel, kind)?.click());
      return true;
    }
  }
  const button = listRow(openTaskId)?.querySelector<HTMLElement>(selector(kind));
  button?.click();
  return button !== undefined && button !== null;
}

/**
 * Once the menu or pop-over that the button opened closes, focus goes back to the row, so the
 * arrows go on from there. A row that moved (its status changed) is found again by its task.
 */
function returnToRow(row: HTMLElement) {
  const id = row.dataset.taskRow!;
  let seen = false;
  let waited = 0;
  const timer = setInterval(() => {
    if (layersOnScreen().some((layer) => !isTaskDrawer(layer))) {
      seen = true;
      return;
    }
    // Give it a moment to open; a button without a menu never does.
    if (!seen && ++waited < 10) return;
    clearInterval(timer);
    if (!seen) return;
    const again = row.isConnected ? row : listRow(id);
    const active = document.activeElement;
    if (again && (active === document.body || again.contains(active))) focusOutlined(again);
  }, 50);
}
