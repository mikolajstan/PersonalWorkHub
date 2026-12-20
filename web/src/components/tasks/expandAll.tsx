import { Anchor, Box } from "@mantine/core";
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
 * Text cut after about four lines, with a fade and "Show more" when there's more. "Expand all"
 * in the panel shows every one in full.
 */
export function Shortened({ children }: { children: ReactNode }) {
  const expandAll = useExpandAll();
  const [open, setOpen] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const full = expandAll || open;

  useLayoutEffect(() => {
    const element = ref.current;
    if (element && !full) setOverflows(element.scrollHeight > element.clientHeight + 1);
  }, [children, full]);

  return (
    <div>
      <Box
        ref={ref}
        className={full ? undefined : classes.clamped}
        data-overflows={overflows || undefined}
      >
        {children}
      </Box>
      {overflows && !expandAll && (
        <Anchor component="button" size="xs" onClick={() => setOpen((value) => !value)}>
          {open ? "Show less" : "Show more"}
        </Anchor>
      )}
    </div>
  );
}
