// Escape leaves a text field, anywhere in the app, so the next Escape (or a shortcut) is heard by
// the page again. The field's own Escape still happens first: cancelling an edit, closing a list.
import { isTaskDrawer, layersOnScreen } from "../shortcuts/layers";

const NOT_TEXT = ["button", "checkbox", "radio", "range", "color", "file", "submit", "reset"];

const isTextField = (element: HTMLElement) =>
  element instanceof HTMLTextAreaElement ||
  element.isContentEditable ||
  (element instanceof HTMLInputElement && !NOT_TEXT.includes(element.type));

function onKeyDown(event: KeyboardEvent) {
  const field = event.target;
  if (event.key !== "Escape" || event.isComposing || !(field instanceof HTMLElement)) return;
  if (!isTextField(field)) return;
  // The terminal's Escape belongs to what runs in it, and a dialog's or pop-over's closes it.
  if (field.closest(".xterm, .mantine-Popover-dropdown")) return;
  const dialog = field.closest("[aria-modal='true']");
  if (dialog && !isTaskDrawer(dialog)) return;
  // The task drawer closes on Escape unless the field says it keeps the key.
  field.setAttribute("data-mantine-stop-propagation", "true");
  // An open list of options or a picker closes with this Escape; the next one leaves the field.
  // A time field's list of hours doesn't listen for Escape: it closes when the field is left.
  const isTime = field.classList.contains("mantine-TimePicker-field");
  if (!isTime && layersOnScreen().some((layer) => !isTaskDrawer(layer))) return;
  // After the field's own handlers have run.
  setTimeout(() => {
    if (document.activeElement === field) field.blur();
  });
}

/** Call once, before the app draws: it has to hear Escape before the panel does. */
export const escapeLeavesFields = () => window.addEventListener("keydown", onKeyDown, true);
