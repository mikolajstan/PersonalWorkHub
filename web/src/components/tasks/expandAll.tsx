import { Box, Button, Divider } from "@mantine/core";
import { IconChevronDown, IconChevronUp } from "@tabler/icons-react";
import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import classes from "./expandAll.module.css";

/**
 * Whether the task panel shows notes and time entries in full ("Expand all") or shortened: note
 * entries cut after a few lines, time entries on one line with the latest few only.
 */
export const ExpandAllContext = createContext(false);
export const useExpandAll = () => useContext(ExpandAllContext);

/**
 * Text cut after about four lines, with a fade and a "Show more" button on a thin line under it
 * when there's more. "Expand all" in the panel shows every one in full. With `divider`, the thin
 * line is there even when nothing is cut (it parts a note's entries), without the button.
 * With `open` and `onOpenChange`, the caller keeps whether it's unfolded (the task panel's notes
 * remember it); without them, it's forgotten when the text goes.
 */
export function Shortened({
  children,
  divider = false,
  open: keptOpen,
  onOpenChange,
}: {
  children: ReactNode;
  divider?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const expandAll = useExpandAll();
  const [ownOpen, setOwnOpen] = useState(false);
  const open = keptOpen ?? ownOpen;
  const setOpen = onOpenChange ?? setOwnOpen;
  const [overflows, setOverflows] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const full = expandAll || open;

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || expandAll) return;
    // Measured while cut, also for text that starts unfolded: it still needs "Show less".
    const cut = element.classList.contains(classes.clamped!);
    element.classList.add(classes.clamped!);
    setOverflows(element.scrollHeight > element.clientHeight + 1);
    if (!cut) element.classList.remove(classes.clamped!);
  }, [children, full, expandAll]);

  return (
    <div>
      <Box
        ref={ref}
        className={full ? undefined : classes.clamped}
        data-overflows={overflows || undefined}
      >
        {children}
      </Box>
      {overflows && !expandAll ? (
        // A thin line with a button in its middle, so it reads as part of the entry's end.
        <Divider
          mt={6}
          labelPosition="center"
          label={
            <Button
              variant="default"
              size="compact-xs"
              radius="xl"
              leftSection={open ? <IconChevronUp size={12} /> : <IconChevronDown size={12} />}
              onClick={() => setOpen(!open)}
            >
              {open ? "Show less" : "Show more"}
            </Button>
          }
        />
      ) : (
        divider && <Divider mt={6} />
      )}
    </div>
  );
}
