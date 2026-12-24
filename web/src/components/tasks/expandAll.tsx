import { Box, Button, Divider } from "@mantine/core";
import { IconChevronDown, IconChevronUp } from "@tabler/icons-react";
import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import classes from "./expandAll.module.css";

/**
 * Whether the Review page shows everything in full ("Expand all") or shortened. (The task panel
 * opens its entries one by one instead: see useExpandables.)
 */
export const ExpandAllContext = createContext(false);
export const useExpandAll = () => useContext(ExpandAllContext);

interface Expandables {
  /** The entries that are longer than what's shown of them shortened, whether open or not. */
  ids: ReadonlySet<number>;
  report: (id: number, longer: boolean) => void;
}

/**
 * Which entries of a task panel's section have more to show than fits, as measured on screen. Its
 * Expand all opens those, and is only there for two or more: a single one has its own button.
 */
export const ExpandablesContext = createContext<Expandables | null>(null);

export function useExpandables(): Expandables {
  const [ids, setIds] = useState<ReadonlySet<number>>(new Set());
  const report = useCallback(
    (id: number, longer: boolean) =>
      setIds((current) => {
        if (current.has(id) === longer) return current;
        const next = new Set(current);
        if (longer) next.add(id);
        else next.delete(id);
        return next;
      }),
    [],
  );
  return useMemo(() => ({ ids, report }), [ids, report]);
}

/** Tells the section whether this entry is longer than what's shown of it shortened. */
export function useReportExpandable(id: number | undefined, longer: boolean) {
  const report = useContext(ExpandablesContext)?.report;
  useLayoutEffect(() => {
    if (id === undefined || !report) return;
    report(id, longer);
    return () => report(id, false);
  }, [id, longer, report]);
}

/**
 * Text cut after about four lines, with a fade and a "Show more" button on a thin line under it
 * when there's more. "Expand all" on the Review page shows every one in full. With `divider`, the thin
 * line is there even when nothing is cut (it parts a note's entries), without the button.
 * With `open` and `onOpenChange`, the caller keeps whether it's unfolded (the task panel's notes
 * remember it); without them, it's forgotten when the text goes. With an `id`, it tells its
 * section's Expand all whether there's more.
 */
export function Shortened({
  id,
  children,
  divider = false,
  open: keptOpen,
  onOpenChange,
}: {
  id?: number;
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
  useReportExpandable(id, overflows);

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
