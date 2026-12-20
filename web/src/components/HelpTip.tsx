import { ActionIcon, Tooltip } from "@mantine/core";
import { IconInfoCircle } from "@tabler/icons-react";
import type { ReactNode } from "react";

/**
 * A small "i" next to a title, with the longer explanation in a box on hover (or on tap on a
 * phone). Cards keep one line of description, and the rest goes here.
 */
export function HelpTip({
  children,
  label = "More about this",
}: {
  children: ReactNode;
  label?: string;
}) {
  return (
    <Tooltip
      label={children}
      multiline
      w={320}
      withArrow
      events={{ hover: true, focus: true, touch: true }}
    >
      <ActionIcon variant="subtle" color="gray" size="sm" aria-label={label}>
        <IconInfoCircle size={16} />
      </ActionIcon>
    </Tooltip>
  );
}
