import { ActionIcon, Indicator, Tooltip } from "@mantine/core";
import { IconTerminal2 } from "@tabler/icons-react";
import { lazy, Suspense, useCallback, useState } from "react";
import { useTerminalStatus } from "../api/terminal";

// The terminal window and xterm.js load only once the terminal is first opened.
const TerminalWindow = lazy(() => import("./TerminalWindow"));

/**
 * The terminal button in the top bar, between the color scheme switch and the bell. It opens the
 * terminal window, where claude runs in this app's folder. Its green dot means terminals are
 * running. It's there while the terminal module is on (Settings, Modules).
 */
export function TerminalButton() {
  const status = useTerminalStatus();
  const [opened, setOpened] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [windowRunning, setWindowRunning] = useState<number | null>(null);
  const hide = useCallback(() => setOpened(false), []);

  if (!status.data?.enabled) return null;
  const { available, unavailableReason } = status.data;
  const running = windowRunning ?? status.data.running;

  return (
    <>
      <Tooltip
        label={available ? "Terminal" : `The terminal can't run here: ${unavailableReason}`}
        multiline={!available}
        w={available ? undefined : 300}
      >
        <Indicator color="green" size={8} offset={4} disabled={running === 0} processing>
          <ActionIcon
            variant={opened ? "filled" : "default"}
            size="lg"
            disabled={!available}
            onClick={() => {
              setLoaded(true);
              setOpened((open) => !open);
            }}
            aria-label={opened ? "Hide the terminal" : "Open the terminal"}
          >
            <IconTerminal2 size={18} />
          </ActionIcon>
        </Indicator>
      </Tooltip>
      {loaded && (
        <Suspense fallback={null}>
          <TerminalWindow
            opened={opened}
            onHide={hide}
            status={status.data}
            onRunningChange={setWindowRunning}
          />
        </Suspense>
      )}
    </>
  );
}
