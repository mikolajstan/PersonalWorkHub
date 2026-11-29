import {
  ActionIcon,
  Badge,
  Button,
  Card,
  ColorSwatch,
  Group,
  SimpleGrid,
  Skeleton,
  Stack,
  Switch,
  Text,
  TextInput,
  Title,
  Tooltip,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  IconArrowBackUp,
  IconChevronDown,
  IconChevronUp,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react";
// The shared `Group` type is renamed here, because Mantine also has a <Group> component.
import { STUCK_AFTER_DAYS, type Color, type Group as ClientGroup, type Tag } from "@workhub/shared";
import { useState, type ReactNode } from "react";
import {
  useCreateGroup,
  useGroups,
  useReorderGroups,
  useSetGroupDeleted,
  useUpdateGroup,
} from "../api/groups";
import { useCreateTag, useSetTagDeleted, useTags, useUpdateTag } from "../api/tags";
import { ColorMenu } from "../components/ColorMenu";
import { EditableText } from "../components/EditableText";

export function SettingsPage() {
  return (
    <Stack maw={1100}>
      <Title order={2}>Settings</Title>
      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="lg">
        <GroupsCard />
        <TagsCard />
      </SimpleGrid>
      <Card withBorder padding="md">
        <Title order={4}>Stuck tasks and alerts</Title>
        <Text size="sm" c="dimmed" mt={4}>
          A task counts as stuck when it stays In progress or Waiting for {STUCK_AFTER_DAYS} days
          without changing status. Changing that number, and browser notifications for alerts, come
          in the next step.
        </Text>
      </Card>
    </Stack>
  );
}

function GroupsCard() {
  const [showDeleted, setShowDeleted] = useState(false);
  // Deleted groups are always loaded, even when hidden, so that moving a group keeps them in
  // their place in the order.
  const groups = useGroups({ includeDeleted: true });
  const createGroup = useCreateGroup();
  const updateGroup = useUpdateGroup();
  const setDeleted = useSetGroupDeleted();
  const reorder = useReorderGroups();

  const all = groups.data ?? [];
  const shown = showDeleted ? all : all.filter((group) => !group.deletedAt);

  /** Swaps a group with the one shown above (-1) or below (+1) it, then saves the new order. */
  function move(group: ClientGroup, direction: -1 | 1) {
    const neighbour = shown[shown.indexOf(group) + direction];
    if (!neighbour) return;
    const order = [...all];
    order[all.indexOf(group)] = neighbour;
    order[all.indexOf(neighbour)] = group;
    reorder.mutate(order);
  }

  const restore = (group: ClientGroup) => setDeleted.mutate({ id: group.id, deleted: false });

  return (
    <ListCard
      title="Groups"
      description="Where your work comes from. Each client belongs to one group, and the dashboard splits your work by group. Clients of a deleted group show under No group until you restore it."
      loading={!groups.data}
      emptyText="No groups. Add one below."
      showDeleted={showDeleted}
      onShowDeletedChange={setShowDeleted}
      addPlaceholder="Add a group and press Enter"
      onAdd={(name) => createGroup.mutateAsync({ name })}
    >
      {shown.map((group, index) => (
        <ListRow
          key={group.id}
          name={group.name}
          color={group.color}
          deleted={Boolean(group.deletedAt)}
          onRename={(name) => updateGroup.mutateAsync({ id: group.id, name })}
          onColorChange={(color) => updateGroup.mutate({ id: group.id, color })}
          onDelete={() =>
            setDeleted.mutate(
              { id: group.id, deleted: true },
              { onSuccess: () => notifyDeleted(`Group "${group.name}"`, () => restore(group)) },
            )
          }
          onRestore={() => restore(group)}
        >
          {!group.deletedAt && (
            <Group gap={0} wrap="nowrap">
              {/* The first group can't go up, nor the last down: their button is hidden, but
                  keeps its space so the buttons stay lined up. */}
              <ActionIcon
                variant="subtle"
                color="gray"
                disabled={reorder.isPending}
                style={{ visibility: index === 0 ? "hidden" : undefined }}
                onClick={() => move(group, -1)}
                aria-label={`Move ${group.name} up`}
              >
                <IconChevronUp size={16} />
              </ActionIcon>
              <ActionIcon
                variant="subtle"
                color="gray"
                disabled={reorder.isPending}
                style={{ visibility: index === shown.length - 1 ? "hidden" : undefined }}
                onClick={() => move(group, 1)}
                aria-label={`Move ${group.name} down`}
              >
                <IconChevronDown size={16} />
              </ActionIcon>
            </Group>
          )}
        </ListRow>
      ))}
    </ListCard>
  );
}

function TagsCard() {
  const [showDeleted, setShowDeleted] = useState(false);
  const tags = useTags({ includeDeleted: showDeleted });
  const createTag = useCreateTag();
  const updateTag = useUpdateTag();
  const setDeleted = useSetTagDeleted();

  const restore = (tag: Tag) => setDeleted.mutate({ id: tag.id, deleted: false });

  return (
    <ListCard
      title="Tags"
      description="Free labels for tasks, for anything groups and projects don't cover. You can also type new tags straight into a task. A deleted tag disappears from its tasks until you restore it."
      loading={!tags.data}
      emptyText="No tags yet. Add one below, or type one into a task's Tags field."
      showDeleted={showDeleted}
      onShowDeletedChange={setShowDeleted}
      addPlaceholder="Add a tag and press Enter"
      onAdd={(name) => createTag.mutateAsync({ name })}
    >
      {tags.data?.map((tag) => (
        <ListRow
          key={tag.id}
          name={tag.name}
          color={tag.color}
          deleted={Boolean(tag.deletedAt)}
          onRename={(name) => updateTag.mutateAsync({ id: tag.id, name })}
          onColorChange={(color) => updateTag.mutate({ id: tag.id, color })}
          onDelete={() =>
            setDeleted.mutate(
              { id: tag.id, deleted: true },
              { onSuccess: () => notifyDeleted(`Tag "${tag.name}"`, () => restore(tag)) },
            )
          }
          onRestore={() => restore(tag)}
        >
          <Text size="xs" c="dimmed" style={{ flexShrink: 0 }}>
            {tag.taskCount} {tag.taskCount === 1 ? "task" : "tasks"}
          </Text>
        </ListRow>
      ))}
    </ListCard>
  );
}

interface ListCardProps {
  title: string;
  description: string;
  loading: boolean;
  emptyText: string;
  showDeleted: boolean;
  onShowDeletedChange: (showDeleted: boolean) => void;
  addPlaceholder: string;
  /** Creates an item with this name. The box empties once the API has saved it. */
  onAdd: (name: string) => Promise<unknown>;
  /** The rows. */
  children: ReactNode[] | undefined;
}

/** A card listing editable items (groups or tags), with a box to add one. */
function ListCard(props: ListCardProps) {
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
        <TextInput
          mt={4}
          size="xs"
          placeholder={props.addPlaceholder}
          leftSection={<IconPlus size={14} />}
          value={name}
          onChange={(event) => setName(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") add();
          }}
          aria-label={props.addPlaceholder}
        />
      </Stack>
    </Card>
  );
}

interface ListRowProps {
  name: string;
  color: Color;
  deleted: boolean;
  /** Saves a new name. If the API refuses it (e.g. the name is taken), the old name comes back. */
  onRename: (name: string) => Promise<unknown>;
  onColorChange: (color: Color) => void;
  onDelete: () => void;
  onRestore: () => void;
  /** Extra details or buttons, shown before the delete button. */
  children?: ReactNode;
}

/** One group or tag: its colour and name (both editable), extras, and Delete or Restore. */
function ListRow({ name, color, deleted, children, ...actions }: ListRowProps) {
  if (deleted) {
    return (
      <Group gap="xs" wrap="nowrap" style={{ opacity: 0.6 }}>
        <ColorSwatch color={`var(--mantine-color-${color}-filled)`} size={18} />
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
    <Group gap="xs" wrap="nowrap">
      <ColorMenu value={color} onChange={actions.onColorChange} />
      <EditableText
        value={name}
        onSave={actions.onRename}
        style={{ flex: 1, minWidth: 0 }}
        aria-label={`Rename ${name}`}
      />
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
  );
}

/** A notification saying something was deleted, with a button to undo it. */
function notifyDeleted(what: string, undo: () => void) {
  const id = notifications.show({
    message: (
      <Group justify="space-between" wrap="nowrap">
        <Text size="sm">{what} was deleted.</Text>
        <Button
          size="compact-sm"
          variant="subtle"
          onClick={() => {
            undo();
            notifications.hide(id);
          }}
        >
          Undo
        </Button>
      </Group>
    ),
  });
}
