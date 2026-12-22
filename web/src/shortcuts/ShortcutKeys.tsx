import type { ReactNode } from "react";
import { comboParts } from "./keys";
import classes from "./ShortcutKeys.module.css";

/** A key's chip, or in its place what says there's none, or that keys are being recorded. */
export function KeyChip({
  state,
  children,
}: {
  state?: "none" | "recording";
  children: ReactNode;
}) {
  return (
    <span className={classes.chip} data-state={state}>
      {children}
    </span>
  );
}

/** A key combination as one chip per key. */
export function ShortcutKeys({ keys }: { keys: string }) {
  return (
    <span className={classes.keys}>
      {comboParts(keys).map((part) => (
        <KeyChip key={part}>{part}</KeyChip>
      ))}
    </span>
  );
}
