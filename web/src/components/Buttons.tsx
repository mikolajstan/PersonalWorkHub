import { Button, Group } from "@mantine/core";
import { IconPlus } from "@tabler/icons-react";
import { Children, type ReactNode } from "react";

// The two rows of buttons the app has everywhere. How every kind of button looks is written down in
// docs/buttons.md.

/**
 * The buttons that end a form or answer a question. Give the way out first and the one that does
 * it last. In a box (a card, a note, a pop-up) they're at its right edge, in that order. A form
 * that isn't in one (`boxed={false}`) has them at the left, under its fields, the main one first.
 * `left` goes at the other edge, or after them: a message, or a button of another kind.
 *
 * It needs the room of a Stack's `md` gap above it. Give `mt` where the gap is smaller, or where
 * there is no Stack.
 */
export function FormActions({
  children,
  left,
  boxed = true,
  mt,
  className,
}: {
  children: ReactNode;
  left?: ReactNode;
  boxed?: boolean;
  mt?: number | string;
  className?: string;
}) {
  if (!boxed) {
    return (
      <Group gap="xs" mt={mt} className={className}>
        {Children.toArray(children).toReversed()}
        {left}
      </Group>
    );
  }
  return (
    <Group justify="space-between" gap="xs" mt={mt} className={className}>
      {left}
      <Group gap="xs" justify="flex-end" ml="auto">
        {children}
      </Group>
    </Group>
  );
}

/** "Add …": what adds one more to the list above it. */
export function AddButton({
  children,
  onClick,
  mt,
}: {
  children: ReactNode;
  onClick: () => void;
  mt?: number;
}) {
  return (
    <Button
      mt={mt}
      size="xs"
      variant="light"
      w="fit-content"
      leftSection={<IconPlus size={14} />}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}
