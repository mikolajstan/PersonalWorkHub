import type { KeyboardEvent } from "react";
import { useRef } from "react";
import { useDraft } from "./useDraft";

interface PickerDraftOptions<T> {
  /** The value as saved, in the picker's format, or null when the field is empty. */
  saved: T | null;
  /** What an empty picker shows when it opens, e.g. today. Not saved until you pick it. */
  suggest: () => T;
  /** Saves a value. Called only when it differs from `saved`. */
  onSave: (value: T | null) => void;
}

/**
 * Connects a Mantine date picker (DatePickerInput, DateTimePicker) to a value on the server, so
 * that it saves once you're done with the dropdown, not after every click or keystroke.
 *
 * Mantine reports each step as a change: typing 14:45 into the time input gives 14:00, 14:04,
 * then 14:45. Saving each of those stores times you never meant, and an alert time that's
 * already in the past pops up at once. So while the dropdown is open, changes stay in a draft.
 * The draft is saved when the dropdown closes after a change (a date picked, a click outside),
 * or when you confirm with the check button or Enter in the time input.
 *
 * - An empty picker opens on a suggested value (`suggest`). Closing it without touching anything
 *   leaves the field empty, so opening a picker just to look never sets a date.
 * - Escape closes the dropdown and drops the draft.
 * - Clearing the field while the dropdown is closed (the clear button) is saved at once.
 *
 * Spread `pickerProps` on the picker, and give a DateTimePicker `submitButtonProps` too. Escape
 * and Enter are caught on the field's wrapper, which sees the dropdown's keys before the picker
 * reacts to them (React passes events through portals, and capture handlers run first).
 */
export function usePickerDraft<T>({ saved, suggest, onSave }: PickerDraftOptions<T>) {
  const [draft, setDraft] = useDraft<T | null>(saved);
  // What happened since the dropdown opened; null while it's closed. A ref, not state, because
  // Mantine calls these handlers one after another in the same event, before React re-renders.
  const session = useRef<{ touched: boolean; value: T | null } | null>(null);

  const commit = (value: T | null) => {
    if (value !== saved) onSave(value);
  };

  const open = () => {
    if (session.current) return;
    const value = draft ?? suggest();
    session.current = { touched: false, value };
    if (draft === null) setDraft(value);
  };

  const change = (value: T | null) => {
    setDraft(value);
    if (session.current) session.current = { touched: true, value };
    // While the dropdown is closed, the change you can make is clearing the field (the ×), which
    // saves at once. Mantine can also adjust the value just after closing (the time field applies
    // its minimum when it loses focus), after the save; that one isn't saved a second time.
    else if (value === null) commit(null);
  };

  // Mantine may report the close twice (the check button closes it, and so does the popover).
  // The first call ends the session, so the second does nothing.
  const close = () => {
    const ended = session.current;
    if (!ended) return;
    session.current = null;
    if (ended.touched) commit(ended.value);
    else setDraft(saved);
  };

  // The suggestion counts once you confirm it, even without changing it.
  const confirm = () => {
    if (session.current) session.current.touched = true;
  };

  const cancel = () => {
    if (session.current) session.current.touched = false;
  };

  const onKeyDownCapture = (event: KeyboardEvent) => {
    if (event.key === "Escape") cancel();
    // Only in a text field: Enter on a calendar button picks a date or a month instead.
    if (event.key === "Enter" && event.target instanceof HTMLInputElement) confirm();
  };

  return {
    pickerProps: {
      value: draft,
      onChange: change,
      onDropdownClose: close,
      popoverProps: { onOpen: open },
      wrapperProps: { onKeyDownCapture },
    },
    submitButtonProps: { onClick: confirm },
  };
}
