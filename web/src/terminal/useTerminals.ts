import { FitAddon } from "@xterm/addon-fit";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { Terminal, type ITheme } from "@xterm/xterm";
import type {
  TerminalClientMessage,
  TerminalServerMessage,
  TerminalSessionInfo,
} from "@workhub/shared";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { queryClient } from "../api/queryClient";

// The terminals in the browser: one WebSocket to the server (/api/terminal) carries all of them,
// and each open terminal gets its own xterm.js screen, kept while you switch between them.

export type Connection = "connecting" | "open" | "reconnecting";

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

export function useTerminals(
  container: RefObject<HTMLDivElement | null>,
  { visible }: { visible: boolean },
) {
  const [sessions, setSessions] = useState<TerminalSessionInfo[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [connection, setConnection] = useState<Connection>("connecting");
  const [error, setError] = useState<string | null>(null);
  const views = useRef(new Map<string, View>());
  const socket = useRef<WebSocket | null>(null);
  const active = useRef<string | null>(null);
  const shown = useRef(visible);
  shown.current = visible;
  // The first time the window opens with no terminal running, one opens by itself.
  const openedFirst = useRef(false);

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
      container.current?.appendChild(element);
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
    (resume?: string) => {
      setError(null);
      send({ type: "open", ...size(), ...(resume ? { resume } : {}) });
    },
    [send, size],
  );

  const close = useCallback((sessionId: string) => send({ type: "close", sessionId }), [send]);

  // The connection, opened again after the server restarts (npm run dev does that often).
  useEffect(() => {
    let stopped = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let delay = 500;

    function connect() {
      const scheme = location.protocol === "https:" ? "wss" : "ws";
      const ws = new WebSocket(`${scheme}://${location.host}/api/terminal`);
      socket.current = ws;
      let firstList = true;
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
            if (firstList && message.sessions.length === 0 && !openedFirst.current) {
              openedFirst.current = true;
              send({ type: "open", ...size() });
            }
            if (message.sessions.length > 0) openedFirst.current = true;
            firstList = false;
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
  }, [send, show, size, viewFor]);

  // Keep the visible terminal fitted to the window as it's resized.
  useEffect(() => {
    const element = container.current;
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
