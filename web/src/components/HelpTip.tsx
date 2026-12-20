import { ActionIcon, Popover, Text } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { IconInfoCircle } from "@tabler/icons-react";
import type { ReactNode } from "react";

/**
 * A small "i" next to a title, with the longer explanation in a pop-up while the pointer is on the
 * "i" (or after a tap on a phone, until the next tap). Cards keep one line of description, and the
 * rest goes here.
 *
 * It's a pop-up in the page's own colours (with a border and a shadow) rather than a tooltip, which
 * is always dark on light or light on dark. The pop-up lets the pointer through: it closes as soon
 * as the pointer leaves the "i", also onto the pop-up, so it never covers what's under it for long.
 */
export function HelpTip({
  children,
  label = "More about this",
}: {
  children: ReactNode;
  label?: string;
}) {
  const [opened, { open, close, toggle }] = useDisclosure(false);
  return (
    <Popover
      opened={opened}
      onChange={(next) => (next ? open() : close())}
      width={340}
      position="bottom-start"
      withArrow
      shadow="md"
      transitionProps={{ transition: "fade", duration: 120 }}
    >
      <Popover.Target>
        <ActionIcon
          variant="subtle"
          color="gray"
          size="sm"
          aria-label={label}
          aria-expanded={opened}
          onMouseEnter={open}
          onMouseLeave={close}
          onFocus={open}
          onBlur={close}
          onClick={toggle}
        >
          <IconInfoCircle size={16} />
        </ActionIcon>
      </Popover.Target>
      <Popover.Dropdown p="md" style={{ pointerEvents: "none" }}>
        {typeof children === "string" ? <Text size="sm">{children}</Text> : children}
      </Popover.Dropdown>
    </Popover>
  );
}
