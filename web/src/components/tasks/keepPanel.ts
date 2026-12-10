/**
 * Put on a field inside the task panel so that Escape there only does the field's own thing
 * (close a picker, cancel an edit), not close the whole panel. The panel (a Mantine Drawer)
 * ignores Escape coming from an element with this attribute.
 */
export const KEEP_PANEL_ON_ESCAPE = { "data-mantine-stop-propagation": true };
