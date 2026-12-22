/** What a modal dialog, menu or pop-over is made of. Tooltips are none of these. */
const LAYERS = "[aria-modal='true'], .mantine-Popover-dropdown, [role='menu'], [role='listbox']";

/** The ones on screen: some stay in the page, hidden, while closed. */
export const layersOnScreen = () =>
  Array.from(document.querySelectorAll(LAYERS)).filter(
    (layer) => layer.getClientRects().length > 0,
  );

/** The task drawer, or a part of it: a dialog that the task's own shortcuts still work over. */
export const isTaskDrawer = (layer: Element) =>
  layer.matches("[data-task-panel]") || layer.querySelector("[data-task-panel]") !== null;
