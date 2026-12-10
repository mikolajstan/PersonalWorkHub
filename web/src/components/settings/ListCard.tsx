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
  TextInput,
  Title,
  Tooltip,
} from "@mantine/core";
import { IconArrowBackUp, IconPlus, IconTrash } from "@tabler/icons-react";
import type { Color } from "@workhub/shared";
import { useState, type ReactNode } from "react";
import { colorCss } from "../../lib/colors";
import { ColorMenu } from "../ColorMenu";
import { EditableText } from "../EditableText";

// The building blocks of Settings' list cards (groups, tags, task statuses).

export interface ListCardProps {
  title: string;
  description: string;
  loading: boolean;
  emptyText: string;
  showDeleted: boolean;
  onShowDeletedChange: (showDeleted: boolean) => void;
  addPlaceholder: string;
  /** Creates an item with this name. The box empties once the API has saved it. */
  onAdd: (name: string) => Promise<unknown>;
  /** Shown under the rows, e.g. a warning about them. */
  notice?: ReactNode;
  /** Shown next to the add box, e.g. a choice that goes with the new item. */
  addExtra?: ReactNode;
  /** The rows. */
  children: ReactNode[] | undefined;
}

/** A card listing editable items (groups or tags), with a box to add one. */
export function ListCard(props: ListCardProps) {
  const [name, setName] = useState("");

  function add() {
    const trimmed = name.trim();
    if (!trimmed) return;
    props.onAdd(trimmed).then(
      () => setName(""),
      () => {}, // Keep what was typed. The reason is already shown as a notification.
    );
  }

  return (
    <Card withBorder padding="md">
      <Group justify="space-between">
        <Title order={4}>{props.title}</Title>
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
        <Group gap="xs" mt={4} wrap="nowrap">
          <TextInput
            size="xs"
            style={{ flex: 1 }}
            placeholder={props.addPlaceholder}
            leftSection={<IconPlus size={14} />}
            value={name}
            onChange={(event) => setName(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") add();
            }}
            aria-label={props.addPlaceholder}
          />
          {props.addExtra}
        </Group>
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
          style={{ flex: 1, minWidth: 0 }}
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
