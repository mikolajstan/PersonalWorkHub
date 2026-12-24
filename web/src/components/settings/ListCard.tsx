import {
  ActionIcon,
  Badge,
  Button,
  Card,
  ColorSwatch,
  Group,
  Skeleton,
  Stack,
  Switch,
  Text,
  Title,
  Tooltip,
} from "@mantine/core";
import { IconArrowBackUp, IconTrash } from "@tabler/icons-react";
import type { Color } from "@workhub/shared";
import type { ReactNode } from "react";
import { colorCss } from "../../lib/colors";
import { ColorMenu } from "../ColorMenu";
import { EditableText } from "../EditableText";
import { HelpTip } from "../HelpTip";
import { AddButton } from "../Buttons";

// The building blocks of Settings' list cards (groups, tags, task statuses).

export interface ListCardProps {
  title: string;
  /** One line under the title. */
  description: string;
  /** The longer explanation, behind an "i" next to the title. */
  help?: ReactNode;
  loading: boolean;
  emptyText: string;
  showDeleted: boolean;
  onShowDeletedChange: (showDeleted: boolean) => void;
  /** The add button's words, e.g. "Add tag". */
  addLabel: string;
  /** Opens the pop-up that adds an item. */
  onAddClick: () => void;
  /** Shown under the rows, e.g. a warning about them. */
  notice?: ReactNode;
  /** The rows. */
  children: ReactNode[] | undefined;
}

/** A card listing editable items (groups, tags or statuses), with a button to add one. */
export function ListCard(props: ListCardProps) {
  return (
    <Card withBorder padding="md">
      <Group justify="space-between">
        <Group gap={4}>
          <Title order={4}>{props.title}</Title>
          {props.help && <HelpTip>{props.help}</HelpTip>}
        </Group>
        <Switch
          size="xs"
          label="Show deleted"
          checked={props.showDeleted}
          onChange={(event) => props.onShowDeletedChange(event.currentTarget.checked)}
        />
      </Group>
      <Text size="sm" c="dimmed" mt={4} mb="sm">
        {props.description}
      </Text>
      <Stack gap={6}>
        {props.loading ? (
          <Skeleton h={90} />
        ) : props.children?.length ? (
          props.children
        ) : (
          <Text size="sm" c="dimmed">
            {props.emptyText}
          </Text>
        )}
        {props.notice}
        <AddButton mt={4} onClick={props.onAddClick}>
          {props.addLabel}
        </AddButton>
      </Stack>
    </Card>
  );
}

export interface ListRowProps {
  name: string;
  color: Color;
  deleted: boolean;
  /** Saves a new name. If the API refuses it (e.g. the name is taken), the old name comes back. */
  onRename: (name: string) => Promise<unknown>;
  onColorChange: (color: Color) => void;
  /** Says why a colour is a poor choice, shown while you pick one. */
  warnColor?: (color: Color) => string | null;
  onDelete: () => void;
  onRestore: () => void;
  /** Extra details or buttons, shown before the delete button. */
  children?: ReactNode;
  /** Let the extras go under the name when the row is narrow (e.g. on a phone). */
  wrap?: boolean;
}

/** One group or tag: its colour and name (both editable), extras, and Delete or Restore. */
export function ListRow({ name, color, deleted, children, wrap, ...actions }: ListRowProps) {
  if (deleted) {
    return (
      <Group gap="xs" wrap="nowrap" style={{ opacity: 0.6 }}>
        <ColorSwatch color={colorCss(color)} size={18} />
        <Text size="sm" fw={600} truncate style={{ flex: 1 }}>
          {name}
        </Text>
        <Badge size="xs" color="gray">
          Deleted
        </Badge>
        {children}
        <Button
          size="compact-xs"
          variant="default"
          leftSection={<IconArrowBackUp size={14} />}
          onClick={actions.onRestore}
        >
          Restore
        </Button>
      </Group>
    );
  }

  return (
    <Group gap="xs" wrap={wrap ? "wrap" : "nowrap"}>
      <Group gap="xs" wrap="nowrap" style={{ flex: 1, minWidth: wrap ? 160 : 0 }}>
        <ColorMenu value={color} onChange={actions.onColorChange} warn={actions.warnColor} />
        <EditableText
          value={name}
          onSave={actions.onRename}
          // Without the room under it, so it's level with the colour and the buttons beside it.
          style={{ flex: 1, minWidth: 0, marginBottom: -10 }}
          aria-label={`Rename ${name}`}
        />
      </Group>
      <Group gap="xs" wrap="nowrap" ml="auto">
        {children}
        <Tooltip label="Delete">
          <ActionIcon
            variant="subtle"
            color="red"
            onClick={actions.onDelete}
            aria-label={`Delete ${name}`}
          >
            <IconTrash size={16} />
          </ActionIcon>
        </Tooltip>
      </Group>
    </Group>
  );
}
