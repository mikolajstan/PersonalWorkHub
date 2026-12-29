import {
  Button,
  Card,
  Group,
  NumberInput,
  SimpleGrid,
  Skeleton,
  Stack,
  Switch,
  Tabs,
  Text,
  Title,
} from "@mantine/core";
import {
  IconAlertTriangle,
  IconBell,
  IconBellOff,
  IconApps,
  IconChecklist,
  IconUsers,
} from "@tabler/icons-react";
// The shared `Group` type is renamed here, because Mantine also has a <Group> component.
import {
  LOG_RETENTION_DAYS_MAX,
  LOG_RETENTION_DAYS_MIN,
  STUCK_AFTER_DAYS_MAX,
  STUCK_AFTER_DAYS_MIN,
  type Group as ClientGroup,
  type Tag,
} from "@workhub/shared";
import { useState, type ReactNode } from "react";
import { useSearchParams } from "react-router";
import { useDraft } from "../lib/useDraft";
import { useGroups, useReorderGroups, useSetGroupDeleted, useUpdateGroup } from "../api/groups";
import { useSettings, useUpdateSettings } from "../api/settings";
import { useCreateTag, useSetTagDeleted, useTags, useUpdateTag } from "../api/tags";
import { useNotificationPermission } from "../alerts/useNotificationPermission";
import { useGroupsLookingLike, useLookAlikeGroups } from "../components/dashboard/chartColors";
import { notifyDeleted } from "../components/notifyDeleted";
import { HelpTip } from "../components/HelpTip";
import { NameModal } from "../components/NameModal";
import { NewGroupModal } from "../components/clients/NewGroupModal";
import { ApiDocsCard } from "../components/settings/ApiDocsCard";
import { AgentGuidelinesCard } from "../components/settings/AgentGuidelinesCard";
import { BackupsCard } from "../components/settings/BackupsCard";
import { ChangeLogCard } from "../components/settings/ChangeLogCard";
import { ListCard, ListRow } from "../components/settings/ListCard";
import { droppedPosition, SortableList } from "../components/SortableList";
import { LookCard } from "../components/settings/LookCard";
import { McpCard } from "../components/settings/McpCard";
import { MorningSummaryCard } from "../components/settings/MorningSummaryCard";
import { ModulesCard } from "../components/settings/ModulesCard";
import { ProjectSetupCard } from "../components/settings/ProjectSetupCard";
import { ReviewSummaryCard } from "../components/settings/ReviewSummaryCard";
import { ShortcutsCard } from "../components/settings/ShortcutsCard";
import { TaskStatusesCard } from "../components/settings/TaskStatusesCard";
import { groupColorWarning, lookAlikeSentence } from "../lib/colors";

/** The Settings tabs (#67), in order. The open one is in the address (?tab=tasks). */
const TABS = [
  { value: "clients", label: "Clients", icon: IconUsers },
  { value: "tasks", label: "Tasks", icon: IconChecklist },
  { value: "app", label: "App", icon: IconApps },
] as const;
type SettingsTab = (typeof TABS)[number]["value"];

export function SettingsPage() {
  const [params, setParams] = useSearchParams();
  const tab: SettingsTab = TABS.find((t) => t.value === params.get("tab"))?.value ?? "clients";

  function openTab(value: string | null) {
    // Keep the rest of the address, such as an open task.
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (!value || value === "clients") next.delete("tab");
        else next.set("tab", value);
        return next;
      },
      { replace: true },
    );
  }

  return (
    <Stack>
      <Title order={2}>Settings</Title>
      <Tabs value={tab} onChange={openTab} keepMounted={false}>
        <Tabs.List mb="lg">
          {TABS.map(({ value, label, icon: Icon }) => (
            <Tabs.Tab key={value} value={value} leftSection={<Icon size={16} stroke={1.6} />}>
              {label}
            </Tabs.Tab>
          ))}
        </Tabs.List>

        <Tabs.Panel value="clients">
          <Stack>
            <GroupsCard />
          </Stack>
        </Tabs.Panel>

        <Tabs.Panel value="tasks">
          <Stack>
            <TaskStatusesCard />
            <SimpleGrid cols={{ base: 1, md: 2 }} spacing="lg">
              <StuckTasksCard />
              <TagsCard />
            </SimpleGrid>
          </Stack>
        </Tabs.Panel>

        <Tabs.Panel value="app">
          <Stack>
            <LookCard />
            <ShortcutsCard />
            <MorningSummaryCard />
            <SimpleGrid cols={{ base: 1, md: 2 }} spacing="lg">
              <NotificationsCard />
              <ModulesCard />
            </SimpleGrid>
            <BackupsCard />
            <ServerLogCard />
            <ChangeLogCard />
            <ApiDocsCard />
            <McpCard />
            <ReviewSummaryCard />
            {/* Last, as they're long. */}
            <ProjectSetupCard />
            <AgentGuidelinesCard />
          </Stack>
        </Tabs.Panel>
      </Tabs>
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
      <Group gap={4}>
        <Title order={4}>Stuck tasks</Title>
        <HelpTip>
          Only statuses marked with the hourglass under Task statuses count (at first In progress
          and Waiting). Stuck tasks get a red badge, and have their own view on the Tasks page.
        </HelpTip>
      </Group>
      <Text size="sm" c="dimmed" mt={4} mb="sm">
        Days without a status change before a task counts as stuck.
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
  const level =
    (updateSettings.isPending && updateSettings.variables.logLevel) || settings.data?.logLevel;
  const savedDays = settings.data?.logRetentionDays;
  // What you type, saved when you leave the box. Empty or out of range goes back.
  const [days, setDays] = useDraft<string | number>(savedDays ?? "");

  function saveDays() {
    const value = Number(days);
    const valid =
      Number.isInteger(value) && value >= LOG_RETENTION_DAYS_MIN && value <= LOG_RETENTION_DAYS_MAX;
    if (!valid || savedDays === undefined) setDays(savedDays ?? "");
    else if (value !== savedDays) updateSettings.mutate({ logRetentionDays: value });
  }

  return (
    <Card withBorder padding="md">
      <Group gap={4}>
        <Title order={4}>Server log</Title>
        <HelpTip>
          In the terminal where the server runs, and in one file per day in data/logs.
        </HelpTip>
      </Group>
      <Text size="sm" c="dimmed" mt={4} mb="sm">
        A line for every change and every refused request.
      </Text>
      {settings.data ? (
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="lg">
          <NumberInput
            label="Days to keep log files"
            description="Lowering it deletes older files right away."
            maw={260}
            min={LOG_RETENTION_DAYS_MIN}
            max={LOG_RETENTION_DAYS_MAX}
            allowDecimal={false}
            allowNegative={false}
            value={days}
            onChange={setDays}
            onBlur={saveDays}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
            }}
          />
          <Switch
            label="Show debug entries"
            description="Every request, to look into a problem. Off again after a restart, unless LOG_LEVEL=debug is in .env."
            checked={level === "debug"}
            onChange={(event) =>
              updateSettings.mutate({ logLevel: event.currentTarget.checked ? "debug" : "info" })
            }
          />
        </SimpleGrid>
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
        <Button size="xs" w="fit-content" leftSection={<IconBell size={14} />} onClick={request}>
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

/**
 * The whole order after the shown items were reordered: hidden ones (deleted groups) stay in
 * their places, and the shown ones fill the other places in their new order.
 */
function keepHiddenInPlace<T>(all: T[], shown: T[], reordered: T[]): T[] {
  const visible = new Set(shown);
  const queue = [...reordered];
  return all.map((item) => (visible.has(item) ? queue.shift()! : item));
}

function GroupsCard() {
  const [showDeleted, setShowDeleted] = useState(false);
  const [adding, setAdding] = useState(false);
  // Deleted groups are always loaded, even when hidden, so that moving a group keeps them in
  // their place in the order.
  const groups = useGroups({ includeDeleted: true });
  const updateGroup = useUpdateGroup();
  const setDeleted = useSetGroupDeleted();
  const reorder = useReorderGroups();

  const all = groups.data ?? [];
  const active = all.filter((group) => !group.deletedAt);
  const shown = showDeleted ? all : active;
  // Colours that are hard to tell apart in the dashboard's charts.
  const lookAlikes = useLookAlikeGroups(active);
  const lookingLike = useGroupsLookingLike(active);

  /** Saves the order shown after a drag. Hidden (deleted) groups keep their places. */
  function reorderShown(next: ClientGroup[]) {
    reorder.mutate(keepHiddenInPlace(all, shown, next));
  }

  const restore = (group: ClientGroup) => setDeleted.mutate({ id: group.id, deleted: false });

  return (
    <>
      <ListCard
        title="Groups"
        description="Where your work comes from. The dashboard splits your work by group."
        help="Each client belongs to one group. Every group also has its own client, like Netivo (internal), for work for the group itself. Deleting a group deletes its own client with it; its other clients show under No group until you restore it."
        loading={!groups.data}
        emptyText="No groups yet."
        showDeleted={showDeleted}
        onShowDeletedChange={setShowDeleted}
        addLabel="Add group"
        onAddClick={() => setAdding(true)}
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
        {shown.length > 0
          ? [
              <SortableList
                key="groups"
                items={shown}
                onReorder={reorderShown}
                locked={(group) => Boolean(group.deletedAt)}
                gripLabel={(group) => `Drag ${group.name} to reorder it`}
              >
                {(group) => (
                  <ListRow
                    name={group.name}
                    color={group.color}
                    deleted={Boolean(group.deletedAt)}
                    onRename={(name) => updateGroup.mutateAsync({ id: group.id, name })}
                    onColorChange={(color) => updateGroup.mutate({ id: group.id, color })}
                    warnColor={(color) => groupColorWarning(lookingLike(color, group.id))}
                    onDelete={() =>
                      setDeleted.mutate(
                        { id: group.id, deleted: true },
                        {
                          onSuccess: () =>
                            notifyDeleted(`Group "${group.name}"`, () => restore(group)),
                        },
                      )
                    }
                    onRestore={() => restore(group)}
                  />
                )}
              </SortableList>,
            ]
          : []}
      </ListCard>
      <NewGroupModal opened={adding} onClose={() => setAdding(false)} />
    </>
  );
}

function TagsCard() {
  const [showDeleted, setShowDeleted] = useState(false);
  const [adding, setAdding] = useState(false);
  const tags = useTags({ includeDeleted: showDeleted });
  const createTag = useCreateTag();
  const updateTag = useUpdateTag();
  const setDeleted = useSetTagDeleted();

  const restore = (tag: Tag) => setDeleted.mutate({ id: tag.id, deleted: false });

  return (
    <>
      <ListCard
        title="Tags"
        description="Free labels for tasks, for anything groups and projects don't cover."
        help="You can also type new tags straight into a task. A deleted tag disappears from its tasks until you restore it."
        loading={!tags.data}
        emptyText="No tags yet."
        showDeleted={showDeleted}
        onShowDeletedChange={setShowDeleted}
        addLabel="Add tag"
        onAddClick={() => setAdding(true)}
      >
        {tags.data?.length
          ? [
              <SortableList
                key="tags"
                items={tags.data}
                onReorder={(items, tag) =>
                  updateTag.mutate({ id: tag.id, position: droppedPosition(items, tag) })
                }
                locked={(tag) => Boolean(tag.deletedAt)}
                gripLabel={(tag) => `Drag ${tag.name} to reorder it`}
              >
                {(tag) => (
                  <ListRow
                    name={tag.name}
                    color={tag.color}
                    deleted={Boolean(tag.deletedAt)}
                    onRename={(name) => updateTag.mutateAsync({ id: tag.id, name })}
                    onColorChange={(color) => updateTag.mutate({ id: tag.id, color })}
                    onDelete={() =>
                      setDeleted.mutate(
                        { id: tag.id, deleted: true },
                        {
                          onSuccess: () => notifyDeleted(`Tag "${tag.name}"`, () => restore(tag)),
                        },
                      )
                    }
                    onRestore={() => restore(tag)}
                  >
                    {/* A fixed width, so "1 task" and "12 tasks" leave every name field as wide. */}
                    <Text size="xs" c="dimmed" w={56} ta="right" style={{ flexShrink: 0 }}>
                      {tag.taskCount} {tag.taskCount === 1 ? "task" : "tasks"}
                    </Text>
                  </ListRow>
                )}
              </SortableList>,
            ]
          : []}
      </ListCard>
      <NameModal
        opened={adding}
        onClose={() => setAdding(false)}
        title="New tag"
        submitLabel="Add tag"
        placeholder="SEO"
        onSubmit={(name) => createTag.mutateAsync({ name })}
      />
    </>
  );
}
