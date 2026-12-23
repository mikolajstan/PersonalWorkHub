import { Button } from "@mantine/core";
import { IconArrowsMaximize, IconArrowsMinimize } from "@tabler/icons-react";

/** Shows a section's or a note's entries in full, or shortened again. */
export function ExpandAllButton({
  expanded,
  onChange,
  label,
}: {
  expanded: boolean;
  onChange: (expanded: boolean) => void;
  /** What it expands, for screen readers, when the button's own words don't say. */
  label?: string;
}) {
  const text = expanded ? "Collapse all" : "Expand all";
  const Icon = expanded ? IconArrowsMinimize : IconArrowsMaximize;
  return (
    <Button
      variant="default"
      size="compact-xs"
      radius="xl"
      leftSection={<Icon size={12} />}
      onClick={() => onChange(!expanded)}
      aria-label={label && `${text} in ${label}`}
    >
      {text}
    </Button>
  );
}
