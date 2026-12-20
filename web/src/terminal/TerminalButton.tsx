import { ActionIcon, Indicator, Tooltip } from "@mantine/core";
import { IconTerminal2 } from "@tabler/icons-react";
import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { useTerminalStatus } from "../api/terminal";
import { openPopout, popoutChannel } from "./popout";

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
      }
    });
    channel.post({ type: "ask" });
    return () => channel.close();
  }, [showInApp]);

  if (!status.data?.enabled) return null;
  const { available, unavailableReason } = status.data;
  const running = popout?.running ?? windowRunning ?? status.data.running;

  function toggle() {
    // Its own window is open: bring it to the front. Blocked by the browser: show it here.
    if (popout) return void (openPopout() || showInApp());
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
          />
        </Suspense>
      )}
    </>
  );
}
