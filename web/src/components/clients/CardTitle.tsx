import { Group, Title, UnstyledButton } from "@mantine/core";
import { IconChevronRight } from "@tabler/icons-react";
import classes from "../tasks/TaskPanelParts.module.css";

/** A card's title, which folds and unfolds the card when it has `onToggle`. */
export function CardTitle({
  title,
  open,
  onToggle,
}: {
  title: string;
  open: boolean;
  onToggle?: () => void;
}) {
  const heading = <Title order={4}>{title}</Title>;
  if (!onToggle) return heading;
  return (
    <UnstyledButton onClick={onToggle} aria-expanded={open}>
      <Group gap={6} wrap="nowrap">
        <IconChevronRight size={16} className={classes.chevron} data-open={open || undefined} />
        {heading}
      </Group>
    </UnstyledButton>
  );
}
