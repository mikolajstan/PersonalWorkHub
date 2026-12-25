import { ActionIcon, Indicator, Tooltip } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconTerminal2 } from "@tabler/icons-react";
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useTerminalStatus } from "../api/terminal";
import { findPopout, popoutChannel, raisePopout } from "./popout";
import { onTerminalRequest, type TerminalRequest } from "./terminalRequest";

/** How long the terminal's own window has to say it's there. */
const ANSWER_MS = 2000;

// The terminal window and xterm.js load only once the terminal is first opened.
const TerminalWindow = lazy(() => import("./TerminalWindow"));

/**
 * The terminal button in the top bar, between the color scheme switch and the bell. It opens the
 * terminal window, where claude runs in this app's folder. Its green dot means terminals are
 * running. It's there while the terminal module is on (Settings, Modules).
 *
 * While the terminal is in a window of its own (popout.ts), the button brings that window to the
 * front instead, and the one in the app isn't drawn.
 */
export function TerminalButton() {
  const status = useTerminalStatus();
  const [opened, setOpened] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [windowRunning, setWindowRunning] = useState<number | null>(null);
  /** The terminal's own window, while it's open: how many terminals run there. */
  const [popout, setPopout] = useState<{ running: number } | null>(null);
  const hide = useCallback(() => setOpened(false), []);
  /** Something to open once the window is up: a task sent to an agent. */
  const [request, setRequest] = useState<TerminalRequest | null>(null);
  const clearRequest = useCallback(() => setRequest(null), []);
  const channelRef = useRef<ReturnType<typeof popoutChannel> | null>(null);
  const inPopout = useRef(false);
  // oxlint-disable-next-line react/refs -- read only by the request handler, never while rendering
  inPopout.current = popout !== null;
  /** What waits for the terminal's own window to answer, by the offer's id. */
  const offers = useRef(new Map<string, { timer: number; take: (pageId: string) => void }>());

  const showInApp = useCallback(() => {
    setPopout(null);
    setLoaded(true);
    setOpened(true);
  }, []);

  const poppedOut = useCallback(() => {
    setPopout((current) => current ?? { running: 0 });
    setOpened(false);
    setWindowRunning(null);
  }, []);

  useEffect(() => {
    const channel = popoutChannel((message) => {
      switch (message.type) {
        case "open":
          setPopout({ running: message.running });
          setOpened(false);
          return;
        case "gone":
          return setPopout(null);
        case "dock":
          // Every tab of the app hears it: the one in front shows the terminal.
          if (document.visibilityState === "visible") showInApp();
          else setPopout(null);
          return;
        case "ready": {
          // The first answer takes it.
          const offer = offers.current.get(message.offerId);
          if (!offer) return;
          offers.current.delete(message.offerId);
          clearTimeout(offer.timer);
          offer.take(message.pageId);
          return;
        }
      }
    });
    channelRef.current = channel;
    channel.post({ type: "ask" });
    const waiting = offers.current;
    return () => {
      for (const offer of waiting.values()) clearTimeout(offer.timer);
      waiting.clear();
      channelRef.current = null;
      channel.close();
    };
  }, [showInApp]);

  /**
   * Hands something to the terminal's own window. When none answers (it closed without saying),
   * `missing` does it here instead.
   */
  const offerToPopout = useCallback(
    (offerId: string, take: (pageId: string) => void, missing: () => void) => {
      const timer = window.setTimeout(() => {
        offers.current.delete(offerId);
        missing();
      }, ANSWER_MS);
      offers.current.set(offerId, { timer, take });
      channelRef.current?.post({ type: "offer", offerId });
    },
    [],
  );

  // Something elsewhere in the app asks for a chat (a task sent to an agent): the terminal in its
  // own window opens it, or this window comes up and does.
  useEffect(
    () =>
      onTerminalRequest((incoming) => {
        const openHere = () => {
          setLoaded(true);
          setOpened(true);
          setRequest(incoming);
        };
        if (!inPopout.current) return openHere();
        // Now, while this is still the click's doing: browsers only focus a window then.
        const raised = raisePopout();
        offerToPopout(
          incoming.id,
          (pageId) => {
            channelRef.current?.post({ type: "request", pageId, request: incoming });
            if (!raised) {
              notifications.show({ message: "Sent to the terminal, in its own window." });
            }
          },
          () => {
            setPopout(null);
            openHere();
          },
        );
      }),
    [offerToPopout],
  );

  if (!status.data?.enabled) return null;
  const { available, unavailableReason } = status.data;
  const running = popout?.running ?? windowRunning ?? status.data.running;

  function toggle() {
    // Its own window is open: bring it to the front.
    if (popout) {
      if (findPopout()) return;
      return offerToPopout(
        crypto.randomUUID(),
        () =>
          void notifications.show({
            message: "The terminal is open in another window or tab. Switch to it there.",
          }),
        showInApp,
      );
    }
    setLoaded(true);
    setOpened((open) => !open);
  }

  return (
    <>
      <Tooltip
        label={
          !available
            ? `The terminal can't run here: ${unavailableReason}`
            : popout
              ? "Terminal, in a window of its own"
              : "Terminal"
        }
        multiline={!available}
        w={available ? undefined : 300}
      >
        <Indicator color="green" size={8} offset={4} disabled={running === 0} processing>
          <ActionIcon
            variant={opened ? "filled" : popout ? "light" : "default"}
            size="lg"
            disabled={!available}
            onClick={toggle}
            // The command bar's "Open the terminal" presses it.
            data-open-terminal={!opened || undefined}
            aria-label={
              popout
                ? "Show the terminal's window"
                : opened
                  ? "Hide the terminal"
                  : "Open the terminal"
            }
          >
            <IconTerminal2 size={18} />
          </ActionIcon>
        </Indicator>
      </Tooltip>
      {loaded && !popout && (
        <Suspense fallback={null}>
          <TerminalWindow
            opened={opened}
            onHide={hide}
            onPoppedOut={poppedOut}
            status={status.data}
            onRunningChange={setWindowRunning}
            request={request}
            onRequestHandled={clearRequest}
          />
        </Suspense>
      )}
    </>
  );
}
