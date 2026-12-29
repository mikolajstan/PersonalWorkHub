import { FitAddon } from "@xterm/addon-fit";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { Terminal, type ITheme } from "@xterm/xterm";
import type {
  AgentEffort,
  AgentModel,
  TerminalClientMessage,
  TerminalServerMessage,
  TerminalSessionInfo,
} from "@workhub/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { queryClient } from "../api/queryClient";

// The terminals in the browser: one WebSocket to the server (/api/terminal) carries all of them,
// and each open terminal gets its own xterm.js screen, kept while you switch between them.
//
// The screens go in `container`, passed as the element itself rather than a ref: the terminal
// window is drawn through a portal that renders nothing at first, so a ref read in an effect would
// still be empty, and the screens wouldn't follow the window's size.

export type Connection = "connecting" | "open" | "reconnecting";

/**
 * What to open: a new chat (in a folder, with extra folders), an earlier one to resume, or a task
 * sent to an agent (which starts or resumes the task's own chat).
 */
export interface OpenOptions {
  resume?: string;
  folder?: string;
  addDirs?: string[];
  model?: AgentModel;
  /** The effort a new chat runs at. A task's chat keeps it when it's resumed. */
  effort?: AgentEffort;
  /** The first message of a new claude chat. */
  prompt?: string;
  /** Trust the folder in claude's settings, so claude doesn't ask. */
  trust?: boolean;
  taskId?: number;
  /** For a task: a new chat, not the one it was sent to before. */
  newChat?: boolean;
  /** For a task: the agent plans first and waits for approval, whatever the prompt note says. */
  plan?: boolean;
  /** Several tasks for one new chat, in this order (in place of `taskId`). */
  tasks?: { id: number; plan?: boolean }[];
  /** The first of `tasks` has a "Shared instructions" note for all of them. */
  sharedInstructions?: boolean;
}

interface View {
  term: Terminal;
  fit: FitAddon;
  element: HTMLDivElement;
}

/** Dark, like most terminal apps, whatever the app's own color scheme. */
const THEME: ITheme = {
  background: "#1a1b1e",
  foreground: "#d9dadc",
  cursor: "#d9dadc",
  selectionBackground: "#3b5b8c",
};

export function useTerminals(container: HTMLDivElement | null, { visible }: { visible: boolean }) {
  const [sessions, setSessions] = useState<TerminalSessionInfo[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [connection, setConnection] = useState<Connection>("connecting");
  const [error, setError] = useState<string | null>(null);
  const views = useRef(new Map<string, View>());
  const socket = useRef<WebSocket | null>(null);
  const active = useRef<string | null>(null);
  const shown = useRef(visible);
  // oxlint-disable-next-line react/refs -- read only by callbacks, never while rendering
  shown.current = visible;

  const send = useCallback((message: TerminalClientMessage) => {
    if (socket.current?.readyState === WebSocket.OPEN) {
      socket.current.send(JSON.stringify(message));
    }
  }, []);

  /** Fits the visible terminal to the window, tells the server its size, and focuses it. */
  const fitActive = useCallback(() => {
    const view = active.current ? views.current.get(active.current) : undefined;
    if (!view || !shown.current) return;
    view.fit.fit();
    send({
      type: "resize",
      sessionId: active.current!,
      cols: view.term.cols,
      rows: view.term.rows,
    });
  }, [send]);

  const show = useCallback(
    (id: string | null) => {
      active.current = id;
      setActiveId(id);
      for (const [key, view] of views.current) {
        // oxlint-disable-next-line react/immutability -- the terminal's own element, outside React
        view.element.style.display = key === id ? "block" : "none";
      }
      requestAnimationFrame(() => {
        fitActive();
        if (id) views.current.get(id)?.term.focus();
      });
    },
    [fitActive],
  );

  const viewFor = useCallback(
    (id: string): View => {
      const existing = views.current.get(id);
      if (existing) return existing;
      const element = document.createElement("div");
      element.style.cssText = "position:absolute;inset:0;padding:6px 0 0 8px;display:none";
      container?.appendChild(element);
      const term = new Terminal({
        fontFamily: 'Menlo, "SF Mono", Monaco, "Cascadia Mono", Consolas, monospace',
        fontSize: 13,
        cursorBlink: true,
        scrollback: 5000,
        theme: THEME,
      });
      const fit = new FitAddon();
      term.loadAddon(fit);
      term.loadAddon(new WebLinksAddon());
      term.open(element);
      term.onData((data) => send({ type: "input", sessionId: id, data }));
      const view = { term, fit, element };
      views.current.set(id, view);
      return view;
    },
    [container, send],
  );

  /** A size for a new terminal: the visible one's, or a guess until it's fitted. */
  const size = useCallback(() => {
    const view = active.current ? views.current.get(active.current) : undefined;
    return view ? { cols: view.term.cols, rows: view.term.rows } : { cols: 100, rows: 30 };
  }, []);

  const open = useCallback(
    ({
      resume,
      folder,
      addDirs,
      model,
      effort,
      prompt,
      trust,
      taskId,
      newChat,
      plan,
      tasks,
      sharedInstructions,
    }: OpenOptions = {}) => {
      setError(null);
      send({
        type: "open",
        ...size(),
        ...(resume ? { resume } : {}),
        ...(folder ? { folder } : {}),
        ...(addDirs?.length ? { addDirs } : {}),
        ...(model ? { model } : {}),
        ...(effort ? { effort } : {}),
        ...(prompt ? { prompt } : {}),
        ...(trust ? { trust } : {}),
        ...(taskId ? { taskId, ...(newChat ? { newChat } : {}), ...(plan ? { plan } : {}) } : {}),
        ...(tasks ? { tasks, ...(sharedInstructions ? { sharedInstructions } : {}) } : {}),
      });
    },
    [send, size],
  );

  const close = useCallback((sessionId: string) => send({ type: "close", sessionId }), [send]);

  // The connection, opened again after the server restarts (npm run dev does that often).
  useEffect(() => {
    if (!container) return; // Not drawn yet: connect once there's somewhere to show terminals.
    let stopped = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let delay = 500;

    function connect() {
      const scheme = location.protocol === "https:" ? "wss" : "ws";
      const ws = new WebSocket(`${scheme}://${location.host}/api/terminal`);
      socket.current = ws;
      ws.onopen = () => {
        delay = 500;
        setConnection("open");
      };
      ws.onclose = (event) => {
        if (stopped) return;
        setConnection("reconnecting");
        // 1008 and 4xxx: the server refused (e.g. the module is off). Its reason says why.
        if (event.reason && event.code !== 1012) setError(event.reason);
        retry = setTimeout(connect, delay);
        delay = Math.min(delay * 2, 5000);
      };
      ws.onmessage = (event: MessageEvent<string>) => {
        const message = JSON.parse(event.data) as TerminalServerMessage;
        switch (message.type) {
          case "sessions": {
            const ids = new Set(message.sessions.map((session) => session.id));
            for (const [id, view] of views.current) {
              if (ids.has(id)) continue;
              view.term.dispose();
              view.element.remove();
              views.current.delete(id);
            }
            setSessions(message.sessions);
            if (!active.current || !ids.has(active.current)) {
              const next =
                message.sessions.findLast((session) => session.running) ?? message.sessions.at(-1);
              show(next?.id ?? null);
            }
            return;
          }
          case "snapshot": {
            const view = viewFor(message.sessionId);
            view.term.reset();
            view.term.write(message.output);
            if (message.sessionId === active.current) show(message.sessionId);
            return;
          }
          case "opened":
            return show(message.sessionId);
          case "output":
            return void views.current.get(message.sessionId)?.term.write(message.data);
          case "error":
            return setError(message.message);
          case "changed":
            return void queryClient.invalidateQueries();
        }
      };
    }

    // Connecting a moment later lets React's development double start (StrictMode) cancel the
    // first try before it opens a connection it would drop right away.
    retry = setTimeout(connect, 0);
    const allViews = views.current;
    return () => {
      stopped = true;
      clearTimeout(retry);
      socket.current?.close();
      for (const view of allViews.values()) view.term.dispose();
      allViews.clear();
    };
  }, [container, show, viewFor]);

  // Keep the visible terminal fitted to the window as it's resized.
  useEffect(() => {
    const element = container;
    if (!element) return;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fitActive);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [container, fitActive]);

  // Showing the window again: fit and focus the terminal.
  useEffect(() => {
    if (visible) show(active.current);
  }, [visible, show]);

  return { sessions, activeId, connection, error, setError, show, open, close };
}
