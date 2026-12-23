// What each shortcut does right now. A component says what an action does while it's on screen
// (useShortcut); the last one to appear wins, and the layout's fallbacks come after all of them.
import { useEffect, useLayoutEffect, useRef } from "react";
import type { ShortcutId } from "./actions";

/** Returns false when it did nothing, so the key keeps its usual job. */
type Handler = () => boolean | void;

const handlers = new Map<ShortcutId, { current: Handler }[]>();

export function useShortcut(id: ShortcutId, handler: Handler, { fallback = false } = {}) {
  const ref = useRef(handler);
  // A layout effect, so the handler is as new as what's on screen: a passive one may run after
  // the next key press, which would then act on the previous render (e.g. no task open yet).
  useLayoutEffect(() => {
    ref.current = handler;
  });
  useEffect(() => {
    const stack = handlers.get(id) ?? [];
    handlers.set(id, stack);
    // Fallbacks go to the bottom: a page's effects run before the layout's around it.
    if (fallback) stack.unshift(ref);
    else stack.push(ref);
    return () => {
      stack.splice(stack.indexOf(ref), 1);
    };
  }, [id, fallback]);
}

/** Runs an action; false when nothing happened. */
export function runShortcut(id: ShortcutId): boolean {
  const handler = handlers.get(id)?.at(-1);
  return handler ? handler.current() !== false : false;
}
