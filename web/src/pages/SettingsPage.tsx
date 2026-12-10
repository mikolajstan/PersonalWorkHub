import {
  ActionIcon,
  Badge,
  Button,
  Card,
  Code,
  ColorSwatch,
  Group,
  NumberInput,
  SimpleGrid,
  Skeleton,
  Stack,
  Switch,
  Text,
  TextInput,
  Title,
  Tooltip,
} from "@mantine/core";
import {
  IconAlertTriangle,
  IconArrowBackUp,
  IconBell,
  IconBellOff,
  IconChevronDown,
  IconChevronUp,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react";
// The shared `Group` type is renamed here, because Mantine also has a <Group> component.
import {
  STUCK_AFTER_DAYS_MAX,
  STUCK_AFTER_DAYS_MIN,
  type Color,
  type Group as ClientGroup,
  type Tag,
} from "@workhub/shared";
import { useState, type ReactNode } from "react";
import { useDraft } from "../lib/useDraft";
import {
  useCreateGroup,
  useGroups,
  useReorderGroups,
  useSetGroupDeleted,
  useUpdateGroup,
} from "../api/groups";
import { useSettings, useUpdateSettings } from "../api/settings";
import { useCreateTag, useSetTagDeleted, useTags, useUpdateTag } from "../api/tags";
import { useNotificationPermission } from "../alerts/useNotificationPermission";
import { ColorMenu } from "../components/ColorMenu";
import { useGroupsLookingLike, useLookAlikeGroups } from "../components/dashboard/chartColors";
import { EditableText } from "../components/EditableText";
import { notifyDeleted } from "../components/notifyDeleted";
import { colorCss, groupColorWarning, lookAlikeSentence } from "../lib/colors";

export function SettingsPage() {
  return (
    <Stack maw={1100}>
      <Title order={2}>Settings</Title>
      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="lg">
        <GroupsCard />
        <TagsCard />
      </SimpleGrid>
      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="lg">
        <StuckTasksCard />
        <NotificationsCard />
      </SimpleGrid>
      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="lg">
        <ServerLogCard />
      </SimpleGrid>
    </Stack>
  );
}

function StuckTasksCard() {
  const settings = useSettings();
  const updateSettings = useUpdateSettings();
  const saved = settings.data?.stuckAfterDays;
  // What you type, saved when you leave the box. Empty or out of range goes back.
  const [draft, setDraft] = useDraft<string | number>(saved ?? "");

  function save() {
    const days = Number(draft);
    const valid =
      Number.isInteger(days) && days >= STUCK_AFTER_DAYS_MIN && days <= STUCK_AFTER_DAYS_MAX;
    if (!valid || saved === undefined) setDraft(saved ?? "");
    else if (days !== saved) updateSettings.mutate({ stuckAfterDays: days });
  }

  return (
    <Card withBorder padding="md">
      <Title order={4}>Stuck tasks</Title>
      <Text size="sm" c="dimmed" mt={4} mb="sm">
        A task counts as stuck when it stays In progress or Waiting this many days without a status
        change. Stuck tasks get a red badge, and have their own view on the Tasks page.
      </Text>
      {settings.data ? (
        <NumberInput
          w={180}
          label="Days before a task is stuck"
          min={STUCK_AFTER_DAYS_MIN}
          max={STUCK_AFTER_DAYS_MAX}
          allowDecimal={false}
          allowNegative={false}
          value={draft}
          onChange={setDraft}
          onBlur={save}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
          }}
        />
      ) : (
        <Skeleton h={60} w={180} />
      )}
    </Card>
  );
}

function ServerLogCard() {
  const settings = useSettings();
  const updateSettings = useUpdateSettings();
  // While a change is on its way, show it already, so the switch moves as soon as it's clicked.
  const level = updateSettings.isPending
    ? updateSettings.variables.logLevel
    : settings.data?.logLevel;

  return (
    <Card withBorder padding="md">
      <Title order={4}>Server log</Title>
      <Text size="sm" c="dimmed" mt={4} mb="sm">
        The server writes a line for each request from the app: in the terminal where it runs, and
        in one file per day in <Code>data/logs</Code>, kept for 14 days unless <Code>.env</Code>{" "}
        says otherwise.
      </Text>
      {settings.data ? (
        <Switch
          label="Show debug entries"
          description="Adds the requests the app makes on its own all day, what each change sent, and the size of each answer. Use it to look into a problem. It turns off again when the server restarts, unless LOG_LEVEL=debug is in .env."
          checked={level === "debug"}
          onChange={(event) =>
            updateSettings.mutate({ logLevel: event.currentTarget.checked ? "debug" : "info" })
          }
        />
      ) : (
        <Skeleton h={60} />
      )}
    </Card>
  );
}

function NotificationsCard() {
  const { state, request } = useNotificationPermission();

  const content: Record<typeof state, ReactNode> = {
    granted: (
      <>
        <Text size="sm">
          Notifications are on in this browser. When a task's alert time comes, one pops up, even if
          the app's tab is behind other windows. Keep the app open in a tab while you work, for
          example as a pinned tab.
        </Text>
        <Button
          variant="default"
          size="xs"
          w="fit-content"
          leftSection={<IconBell size={14} />}
          onClick={() =>
            new Notification("Work Hub", {
              body: "Notifications work. Alerts will look like this.",
            })
          }
        >
          Send a test notification
        </Button>
      </>
    ),
    default: (
      <>
        <Text size="sm">
          When a task's alert time comes, a message shows inside the app. Turn on notifications to
          get them outside the browser too, even when the app's tab is behind other windows.
        </Text>
        <Button w="fit-content" leftSection={<IconBell size={16} />} onClick={request}>
          Turn on notifications
        </Button>
      </>
    ),
    denied: (
      <Text size="sm">
        This browser blocks notifications from the app, so alerts only show inside it. To allow
        them, click the icon at the left of the address bar, allow Notifications, then reload the
        page.
      </Text>
    ),
    unsupported: (
      <Text size="sm">
        This browser can't show notifications, so alerts only show inside the app.
      </Text>
    ),
  };

  return (
    <Card withBorder padding="md">
      <Group gap="xs" mb="sm">
        {state === "granted" ? <IconBell size={18} /> : <IconBellOff size={18} />}
        <Title order={4}>Notifications</Title>
      </Group>
      <Stack gap="sm">{content[state]}</Stack>
    </Card>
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
  const active = all.filter((group) => !group.deletedAt);
  const shown = showDeleted ? all : active;
  // Colours that are hard to tell apart in the dashboard's charts.
  const lookAlikes = useLookAlikeGroups(active);
  const lookingLike = useGroupsLookingLike(active);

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
      description="Where your work comes from. Each client belongs to one group, and the dashboard splits your work by group. Every group also has its own client, like Netivo (internal), for work for the group itself. Deleting a group deletes its own client with it; its other clients show under No group until you restore it."
      loading={!groups.data}
      emptyText="No groups. Add one below."
      showDeleted={showDeleted}
      onShowDeletedChange={setShowDeleted}
      addPlaceholder="Add a group and press Enter"
      onAdd={(name) => createGroup.mutateAsync({ name })}
      notice={
        lookAlikes.length > 0 && (
          <Group gap={6} wrap="nowrap" align="flex-start" mt={4}>
            <IconAlertTriangle
              size={16}
              color="var(--mantine-color-yellow-filled)"
              style={{ flexShrink: 0, marginTop: 2 }}
            />
            <Text size="sm">
              On the dashboard, {lookAlikeSentence(lookAlikes.map(([a, b]) => [a.name, b.name]))}.
              Pick a more different colour for one of them.
            </Text>
          </Group>
        )
      }
    >
      {shown.map((group, index) => (
        <ListRow
          key={group.id}
          name={group.name}
          color={group.color}
          deleted={Boolean(group.deletedAt)}
          onRename={(name) => updateGroup.mutateAsync({ id: group.id, name })}
          onColorChange={(color) => updateGroup.mutate({ id: group.id, color })}
          warnColor={(color) => groupColorWarning(lookingLike(color, group.id))}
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
  /** Shown under the rows, e.g. a warning about them. */
  notice?: ReactNode;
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
        {props.notice}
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
  /** Says why a colour is a poor choice, shown while you pick one. */
  warnColor?: (color: Color) => string | null;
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
    <Group gap="xs" wrap="nowrap">
      <ColorMenu value={color} onChange={actions.onColorChange} warn={actions.warnColor} />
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
