import {
  ActionIcon,
  Button,
  Group,
  Menu,
  Modal,
  Select,
  Stack,
  Text,
  Tooltip,
} from "@mantine/core";
import {
  IconArrowsExchange,
  IconChevronDown,
  IconChevronUp,
  IconHourglassHigh,
  IconStar,
  IconStarFilled,
} from "@tabler/icons-react";
import {
  STATUS_CATEGORIES,
  STATUS_CATEGORY_LABELS,
  type StatusCategory,
  type TaskStatusDefinition,
} from "@workhub/shared";
import { useState } from "react";
import {
  useCreateTaskStatus,
  useRestoreTaskStatus,
  useRetireTaskStatus,
  useTaskStatusList,
  useUpdateTaskStatus,
} from "../../api/taskStatuses";
import { NameModal } from "../NameModal";
import { notifyDeleted } from "../notifyDeleted";
import { ListCard, ListRow } from "./ListCard";

const CATEGORY_OPTIONS = STATUS_CATEGORIES.map((value) => ({
  value,
  label: STATUS_CATEGORY_LABELS[value],
}));

/** What each kind of status means to the app, shown over its statuses. */
const KIND_MEANINGS: Record<StatusCategory, string> = {
  todo: "Open, not started yet. New tasks and Reopen use its star.",
  in_progress: "Open and being worked on. The first move here sets the task's start date.",
  waiting: "Open, but waiting for someone else, such as a client's reply.",
  done: "Closed and finished: sets the end date, and counts as done on the dashboard.",
  cancelled: "Closed without being done: sets the end date, doesn't count as done.",
};

/** Whether statuses of a kind count for stuck when nothing says otherwise. */
const stuckByDefault = (category: StatusCategory) =>
  category === "in_progress" || category === "waiting";

/**
 * The statuses a task can have, grouped by their kind (category): the kind decides what a status
 * means to the app (open or closed, started, done). Rename, recolour, reorder, add, delete and
 * move statuses to another kind here.
 */
export function TaskStatusesCard() {
  const [showDeleted, setShowDeleted] = useState(false);
  const [adding, setAdding] = useState(false);
  const [newCategory, setNewCategory] = useState<StatusCategory>("in_progress");
  const [deleting, setDeleting] = useState<TaskStatusDefinition | null>(null);
  const list = useTaskStatusList();
  const createStatus = useCreateTaskStatus();
  const updateStatus = useUpdateTaskStatus();
  const retireStatus = useRetireTaskStatus();
  const restoreStatus = useRestoreTaskStatus();

  const all = list.data ?? [];
  const active = all.filter((status) => !status.deletedAt);
  const shown = showDeleted ? all : active;

  /** Swaps a status's place with the one shown above (-1) or below (+1) it in its kind. */
  function move(status: TaskStatusDefinition, direction: -1 | 1) {
    const sameKind = shown.filter((other) => other.category === status.category);
    const neighbour = sameKind[sameKind.indexOf(status) + direction];
    if (!neighbour) return;
    updateStatus.mutate({ id: status.id, position: neighbour.position });
    updateStatus.mutate({ id: neighbour.id, position: status.position });
  }

  /** Moves a status to another kind. Its stuck mark follows the new kind's usual one. */
  function changeKind(status: TaskStatusDefinition, category: StatusCategory) {
    updateStatus.mutate({ id: status.id, category, countsForStuck: stuckByDefault(category) });
  }

  const restore = (status: TaskStatusDefinition) => restoreStatus.mutate(status.id);

  function retire(status: TaskStatusDefinition, moveTasksTo?: string) {
    retireStatus.mutate(
      { id: status.id, moveTasksTo },
      { onSuccess: () => notifyDeleted(`Status "${status.label}"`, () => restore(status)) },
    );
  }

  const rows = (category: StatusCategory) => {
    const sameKind = shown.filter((status) => status.category === category);
    return sameKind.map((status, index) => {
      const kind = STATUS_CATEGORY_LABELS[status.category];
      const locked = status.taskCount > 0 || status.isDefault;
      return (
        <ListRow
          key={status.id}
          name={status.label}
          color={status.color}
          deleted={Boolean(status.deletedAt)}
          wrap
          onRename={(label) => updateStatus.mutateAsync({ id: status.id, label })}
          onColorChange={(color) => updateStatus.mutate({ id: status.id, color })}
          onDelete={() => (status.taskCount > 0 ? setDeleting(status) : retire(status))}
          onRestore={() => restore(status)}
        >
          {!status.deletedAt && (
            <Group gap={4} wrap="nowrap">
              <Text size="xs" c="dimmed" w={52} ta="right">
                {status.taskCount} {status.taskCount === 1 ? "task" : "tasks"}
              </Text>
              <Menu position="bottom-end" withinPortal>
                <Menu.Target>
                  <Tooltip
                    label={
                      status.taskCount > 0
                        ? "Tasks have this status, so it stays in its kind. Add a new status instead."
                        : status.isDefault
                          ? "The starred status stays. Star another one first."
                          : "Move to another kind"
                    }
                  >
                    <ActionIcon
                      variant="subtle"
                      color="gray"
                      disabled={locked}
                      aria-label={`Move ${status.label} to another kind`}
                    >
                      <IconArrowsExchange size={16} />
                    </ActionIcon>
                  </Tooltip>
                </Menu.Target>
                <Menu.Dropdown>
                  <Menu.Label>Move to</Menu.Label>
                  {STATUS_CATEGORIES.filter((other) => other !== status.category).map((other) => (
                    <Menu.Item key={other} onClick={() => changeKind(status, other)}>
                      {STATUS_CATEGORY_LABELS[other]}
                    </Menu.Item>
                  ))}
                </Menu.Dropdown>
              </Menu>
              <Tooltip
                label={
                  status.isDefault ? `What ${kind} starts with` : `Make it what ${kind} starts with`
                }
              >
                <ActionIcon
                  variant="subtle"
                  color={status.isDefault ? "yellow" : "gray"}
                  onClick={() =>
                    !status.isDefault && updateStatus.mutate({ id: status.id, isDefault: true })
                  }
                  aria-label={`Make ${status.label} the default for ${kind}`}
                  aria-pressed={status.isDefault}
                >
                  {status.isDefault ? <IconStarFilled size={16} /> : <IconStar size={16} />}
                </ActionIcon>
              </Tooltip>
              <Tooltip
                label={status.countsForStuck ? "Counts for stuck" : "Doesn't count for stuck"}
              >
                <ActionIcon
                  variant={status.countsForStuck ? "light" : "subtle"}
                  color={status.countsForStuck ? "red" : "gray"}
                  onClick={() =>
                    updateStatus.mutate({ id: status.id, countsForStuck: !status.countsForStuck })
                  }
                  aria-label={`${status.label} counts for stuck`}
                  aria-pressed={status.countsForStuck}
                >
                  <IconHourglassHigh size={16} />
                </ActionIcon>
              </Tooltip>
              {/* The first status of a kind can't go up, nor the last down: their button is
                  hidden, but keeps its space so the buttons stay lined up. */}
              <ActionIcon
                variant="subtle"
                color="gray"
                disabled={updateStatus.isPending}
                style={{ visibility: index === 0 ? "hidden" : undefined }}
                onClick={() => move(status, -1)}
                aria-label={`Move ${status.label} up`}
              >
                <IconChevronUp size={16} />
              </ActionIcon>
              <ActionIcon
                variant="subtle"
                color="gray"
                disabled={updateStatus.isPending}
                style={{ visibility: index === sameKind.length - 1 ? "hidden" : undefined }}
                onClick={() => move(status, 1)}
                aria-label={`Move ${status.label} down`}
              >
                <IconChevronDown size={16} />
              </ActionIcon>
            </Group>
          )}
        </ListRow>
      );
    });
  };

  return (
    <>
      <ListCard
        title="Task statuses"
        description="The statuses a task can have, grouped by kind: the kind decides what a status means to the app. The star marks what each kind starts with, the hourglass what counts for stuck."
        loading={!list.data}
        emptyText="No statuses."
        showDeleted={showDeleted}
        onShowDeletedChange={setShowDeleted}
        addLabel="Add status"
        onAddClick={() => setAdding(true)}
      >
        {list.data &&
          STATUS_CATEGORIES.map((category) => (
            <Stack key={category} gap={6} mt="xs">
              <div>
                <Text fw={600} size="sm">
                  {STATUS_CATEGORY_LABELS[category]}
                </Text>
                <Text size="xs" c="dimmed">
                  {KIND_MEANINGS[category]}
                </Text>
              </div>
              {rows(category)}
            </Stack>
          ))}
      </ListCard>

      <NameModal
        opened={adding}
        onClose={() => setAdding(false)}
        title="New status"
        submitLabel="Add status"
        placeholder="In review"
        onSubmit={(label) => createStatus.mutateAsync({ label, category: newCategory })}
      >
        <Select
          label="Kind"
          description={KIND_MEANINGS[newCategory]}
          data={CATEGORY_OPTIONS}
          value={newCategory}
          onChange={(value) => value && setNewCategory(value as StatusCategory)}
          allowDeselect={false}
          comboboxProps={{ withinPortal: true }}
        />
      </NameModal>

      <MoveTasksModal
        status={deleting}
        statuses={active}
        onClose={() => setDeleting(null)}
        onConfirm={(moveTasksTo) => {
          if (deleting) retire(deleting, moveTasksTo);
          setDeleting(null);
        }}
      />
    </>
  );
}

/** Asks where the tasks of a status go before it's deleted. */
function MoveTasksModal({
  status,
  statuses,
  onClose,
  onConfirm,
}: {
  status: TaskStatusDefinition | null;
  statuses: TaskStatusDefinition[];
  onClose: () => void;
  onConfirm: (moveTasksTo: string) => void;
}) {
  const others = statuses.filter((other) => other.id !== status?.id);
  // Start with another status of the same kind, so the tasks keep their meaning.
  const suggested =
    others.find((other) => other.category === status?.category && other.isDefault) ??
    others.find((other) => other.category === status?.category) ??
    others[0];
  const [picked, setPicked] = useState<string | null>(null);
  const target = picked ?? suggested?.key ?? null;

  return (
    <Modal
      opened={status !== null}
      onClose={() => {
        setPicked(null);
        onClose();
      }}
      title={`Delete the status "${status?.label}"?`}
      centered
    >
      <Stack gap="md">
        <Text size="sm">
          {status?.taskCount} {status?.taskCount === 1 ? "task has" : "tasks have"} this status.
          They move to the status you pick, each with the change in its history. Their history keeps
          the old status's name, and you can restore it later.
        </Text>
        <Select
          label="Move them to"
          data={others.map((other) => ({
            value: other.key,
            // The kind too, unless the label already says it.
            label:
              other.label === STATUS_CATEGORY_LABELS[other.category]
                ? other.label
                : `${other.label} (${STATUS_CATEGORY_LABELS[other.category]})`,
          }))}
          value={target}
          onChange={setPicked}
          allowDeselect={false}
        />
        <Group justify="flex-end" gap="xs">
          <Button variant="default" onClick={onClose}>
            Back
          </Button>
          <Button
            color="red"
            disabled={!target}
            onClick={() => {
              setPicked(null);
              if (target) onConfirm(target);
            }}
          >
            Move and delete
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
