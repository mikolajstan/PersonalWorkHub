import { useCallback } from "react";
import { useSearchParams } from "react-router";

/**
 * The open task lives in the address bar (?task=12), so a task can be linked to, and the
 * browser's back button closes it. Any page can open a task this way.
 */
export function useOpenTask() {
  const [params, setParams] = useSearchParams();
  const value = params.get("task");
  const openTaskId = value && /^\d+$/.test(value) ? Number(value) : null;

  const openTask = useCallback(
    (id: number) =>
      setParams((current) => {
        const next = new URLSearchParams(current);
        next.set("task", String(id));
        return next;
      }),
    [setParams],
  );

  const closeTask = useCallback(
    () =>
      setParams((current) => {
        const next = new URLSearchParams(current);
        next.delete("task");
        return next;
      }),
    [setParams],
  );

  return { openTaskId, openTask, closeTask };
}
