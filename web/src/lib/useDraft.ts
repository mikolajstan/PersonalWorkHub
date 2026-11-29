import { useState } from "react";

/**
 * Local, editable copy of a value that comes from the server, e.g. a task's title while you
 * type. When the server's value changes (after saving, or another update), the draft resets
 * to it. This is React's recommended way to reset state when a prop changes, without an effect.
 */
export function useDraft<T>(serverValue: T) {
  const [draft, setDraft] = useState(serverValue);
  const [lastServerValue, setLastServerValue] = useState(serverValue);
  if (serverValue !== lastServerValue) {
    setLastServerValue(serverValue);
    setDraft(serverValue);
  }
  return [draft, setDraft] as const;
}
