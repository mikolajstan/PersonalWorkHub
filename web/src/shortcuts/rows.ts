// The highlight on a page's task rows: real keyboard focus on the row, moved with the arrows. The
// rows are read from the page each time, so their order is the one on screen.

const ROW = "[data-task-row]";

const focusedRow = () => document.activeElement?.closest<HTMLElement>(ROW) ?? null;

/** The last highlighted row: the task, and where it was, for when the list has changed. */
let last: { page: string; id: string; index: number; element: HTMLElement } | null = null;

/**
 * The element whose focus showed an outline when it arrived. Asking at the key press is too late:
 * Shift alone already outlines a row that the mouse focused.
 */
let outlined: EventTarget | null = null;
document.addEventListener("focusin", ({ target }) => {
  outlined = target instanceof Element && target.matches(":focus-visible") ? target : null;
});

/** Asks for the outline, which Safari and Firefox leave off focus moved by a script. */
export const focusOutlined = (element: HTMLElement) => {
  element.focus({ preventScroll: true, focusVisible: true });
  // No focusin comes when it already had focus, e.g. an arrow on the last row.
  outlined = element;
};

/** The row the user sees as highlighted: not one that only holds focus after a click. */
export function highlightedRow() {
  const row = focusedRow();
  if (row && document.activeElement === outlined) return row;
  if (row) {
    // The arrows go on from the clicked row. One in the task panel is not in the page's list.
    if (row.closest("main")) remember(pageRows(), row);
    // Take away the outline that pressing Shift just drew, as this row isn't the one acted on.
    (document.activeElement as HTMLElement).blur();
  }
  return null;
}

/** A task's row in the page itself, not one in the task panel. */
export const listRow = (taskId: number | string) =>
  document.querySelector<HTMLElement>(`main [data-task-row="${taskId}"]`);

/** The page's task rows, without those in the task panel. */
const pageRows = () => Array.from(document.querySelectorAll<HTMLElement>(`main ${ROW}`));

/** Keeps the row as the one the arrows go on from. */
function remember(rows: HTMLElement[], element: HTMLElement) {
  last = {
    page: location.pathname,
    id: element.dataset.taskRow!,
    index: rows.indexOf(element),
    element,
  };
}

function highlight(rows: HTMLElement[], index: number) {
  const element = rows[Math.max(0, Math.min(index, rows.length - 1))]!;
  remember(rows, element);
  focusOutlined(element);
  element.scrollIntoView({ block: "nearest" });
  return Number(element.dataset.taskRow);
}

/**
 * Highlights the next or previous row, and returns its task's id; null with no rows on the page.
 * From the list's search box it starts at the first row. Elsewhere, with no row focused, it goes
 * on from the last highlighted one, else from the open task's.
 */
export function moveHighlight(step: 1 | -1, openTaskId: number | null): number | null {
  const rows = pageRows();
  if (rows.length === 0) return null;
  if (step === 1 && document.activeElement?.matches("[data-list-search]")) {
    return highlight(rows, 0);
  }

  const focused = focusedRow();
  const current = focused ? rows.indexOf(focused) : -1;
  if (current >= 0) return highlight(rows, current + step);

  if (last && last.page === location.pathname) {
    let found = rows.indexOf(last.element);
    if (found < 0) found = rows.findIndex((row) => row.dataset.taskRow === last!.id);
    if (found >= 0) return highlight(rows, found + step);
    // It left the list: the row that moved into its place is the next one.
    return highlight(rows, step === 1 ? last.index : last.index - 1);
  }

  const opened = rows.findIndex((row) => row.dataset.taskRow === String(openTaskId));
  if (opened >= 0) return highlight(rows, opened + step);
  return highlight(rows, step === 1 ? 0 : rows.length - 1);
}
