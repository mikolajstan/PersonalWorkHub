import { ActionIcon, Popover, Text } from "@mantine/core";
import { IconInfoCircle } from "@tabler/icons-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

/** How long the pop-up waits after the pointer leaves, so it can cross from the "i" onto it. */
const CLOSE_DELAY = 200;

/**
 * A small "i" next to a title, with the longer explanation in a pop-up. Cards keep one line of
 * description, and the rest goes here.
 *
 * It opens while the pointer is on the "i" and stays open while the pointer is on the pop-up, so
 * its text can be read at leisure or copied; it closes shortly after the pointer leaves both. On a
 * phone a tap opens it and a tap elsewhere closes it. It's a pop-up in the page's
 * own colours (with a border and a shadow) rather than a tooltip, which is always dark on light or
 * light on dark.
 */
export function HelpTip({
  children,
  label = "More about this",
}: {
  children: ReactNode;
  label?: string;
}) {
  const [opened, setOpened] = useState(false);
  const closing = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const stay = () => {
    clearTimeout(closing.current);
    setOpened(true);
  };
  const leave = () => {
    clearTimeout(closing.current);
    closing.current = setTimeout(() => setOpened(false), CLOSE_DELAY);
  };
  useEffect(() => () => clearTimeout(closing.current), []);

  return (
    <Popover
      opened={opened}
      onChange={setOpened}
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
          onMouseEnter={stay}
          onMouseLeave={leave}
          onFocus={stay}
          onBlur={leave}
          onClick={stay}
        >
          <IconInfoCircle size={16} />
        </ActionIcon>
      </Popover.Target>
      <Popover.Dropdown p="md" onMouseEnter={stay} onMouseLeave={leave}>
        {typeof children === "string" ? <Text size="sm">{children}</Text> : children}
      </Popover.Dropdown>
    </Popover>
  );
}
