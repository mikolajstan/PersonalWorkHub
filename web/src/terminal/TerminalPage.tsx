import { Center, Loader, Text } from "@mantine/core";
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useTerminalStatus } from "../api/terminal";
import { popoutChannel } from "./popout";
import type { TerminalRequest } from "./terminalRequest";

const TerminalWindow = lazy(() => import("./TerminalWindow"));

/**
 * /terminal: the terminal on a page of its own, which the terminal window's pop-out button opens
 * as a separate window (popout.ts), to put anywhere, such as on another screen. It tells the app's
 * tabs that it's open and how many terminals run, and "put it back" hands the terminal to them.
 */
export function TerminalPage() {
  const status = useTerminalStatus();
  const channel = useRef<ReturnType<typeof popoutChannel> | null>(null);
  const running = useRef(0);
  /** A chat the app asked for (a task sent to an agent), opened once the terminal connects. */
  const [request, setRequest] = useState<TerminalRequest | null>(null);
  const clearRequest = useCallback(() => setRequest(null), []);

  useEffect(() => {
    const previous = document.title;
    document.title = "Terminal · Work Hub";
    return () => void (document.title = previous);
  }, []);

  useEffect(() => {
    // Tells this window from another one on the same page, so only one takes a request.
    const pageId = crypto.randomUUID();
    const current = popoutChannel((message) => {
      if (message.type === "ask") current.post({ type: "open", running: running.current });
      if (message.type === "offer") {
        current.post({ type: "ready", offerId: message.offerId, pageId });
      }
      if (message.type === "request" && message.pageId === pageId) {
        setRequest(message.request);
        window.focus(); // Where the browser allows it.
      }
    });
    channel.current = current;
    current.post({ type: "open", running: running.current });
    const gone = () => current.post({ type: "gone" });
    window.addEventListener("pagehide", gone);
    return () => {
      window.removeEventListener("pagehide", gone);
      gone();
      current.close();
      channel.current = null;
    };
  }, []);

  const onRunningChange = useCallback((count: number) => {
    running.current = count;
    channel.current?.post({ type: "open", running: count });
  }, []);

  const dock = useCallback(() => {
    channel.current?.post({ type: "dock" });
    window.close();
    // A window the app didn't open (/terminal typed into a tab) can't close itself: go to the app.
    if (!window.closed) location.assign("/tasks");
  }, []);

  if (!status.data) {
    return (
      <Center h="100vh">
        {status.isError ? <Text c="dimmed">The server doesn't answer.</Text> : <Loader />}
      </Center>
    );
  }
  const { enabled, available, unavailableReason } = status.data;
  if (!enabled || !available) {
    return (
      <Center h="100vh" p="md">
        <Text c="dimmed" ta="center">
          {enabled
            ? `The terminal can't run here: ${unavailableReason}`
            : "The terminal is switched off in Settings."}
        </Text>
      </Center>
    );
  }
  return (
    <Suspense fallback={null}>
      <TerminalWindow
        popout
        opened
        onHide={dock}
        status={status.data}
        onRunningChange={onRunningChange}
        request={request}
        onRequestHandled={clearRequest}
      />
    </Suspense>
  );
}
