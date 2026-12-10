import { ActionIcon, Button, Group, Modal, Select, Stack, Text, Tooltip } from "@mantine/core";
import {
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
import { notifyDeleted } from "../notifyDeleted";
import { ListCard, ListRow } from "./ListCard";

const CATEGORY_OPTIONS = STATUS_CATEGORIES.map((value) => ({
  value,
  label: STATUS_CATEGORY_LABELS[value],
}));

/**
 * The statuses a task can have: rename, recolour, reorder, add and delete them. Each belongs to a
 * kind (category), which decides what it means to the app: open or closed, started, done.
 */
export function TaskStatusesCard() {
  const [showDeleted, setShowDeleted] = useState(false);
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

  /** Swaps a status's place with the one shown above (-1) or below (+1) it. */
  function move(status: TaskStatusDefinition, direction: -1 | 1) {
    const neighbour = shown[shown.indexOf(status) + direction];
    if (!neighbour) return;
    updateStatus.mutate({ id: status.id, position: neighbour.position });
    updateStatus.mutate({ id: neighbour.id, position: status.position });
  }

  const restore = (status: TaskStatusDefinition) => restoreStatus.mutate(status.id);

  function retire(status: TaskStatusDefinition, moveTasksTo?: string) {
    retireStatus.mutate(
      { id: status.id, moveTasksTo },
      { onSuccess: () => notifyDeleted(`Status "${status.label}"`, () => restore(status)) },
    );
  }

  return (
    <>
      <ListCard
        title="Task statuses"
        description="The statuses a task can have, in the order menus show them. Each is of one kind, which decides what it means: To do, In progress and Waiting are open, Done and Cancelled close a task. The star marks the status each kind starts with (new tasks, the done circle, Reopen, Cancel task). The hourglass marks the statuses that count for stuck."
        loading={!list.data}
        emptyText="No statuses."
        showDeleted={showDeleted}
        onShowDeletedChange={setShowDeleted}
        addPlaceholder="Add a status and press Enter"
        onAdd={(label) => createStatus.mutateAsync({ label, category: newCategory })}
        addExtra={
          <Select
            size="xs"
            w={130}
            data={CATEGORY_OPTIONS}
            value={newCategory}
            onChange={(value) => value && setNewCategory(value as StatusCategory)}
            allowDeselect={false}
            aria-label="Kind of the new status"
          />
        }
      >
        {shown.map((status, index) => {
          const kind = STATUS_CATEGORY_LABELS[status.category];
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
                  <Tooltip
                    label={
                      status.taskCount > 0
                        ? "Tasks have this status, so its kind can't change"
                        : "What this status means"
                    }
                  >
                    <Select
                      size="xs"
                      w={118}
                      data={CATEGORY_OPTIONS}
                      value={status.category}
                      disabled={status.taskCount > 0 || status.isDefault}
                      onChange={(value) =>
                        value &&
                        updateStatus.mutate({ id: status.id, category: value as StatusCategory })
                      }
                      allowDeselect={false}
                      aria-label={`Kind of ${status.label}`}
                    />
                  </Tooltip>
                  <Tooltip
                    label={
                      status.isDefault
                        ? `What ${kind} starts with`
                        : `Make it what ${kind} starts with`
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
                        updateStatus.mutate({
                          id: status.id,
                          countsForStuck: !status.countsForStuck,
                        })
                      }
                      aria-label={`${status.label} counts for stuck`}
                      aria-pressed={status.countsForStuck}
                    >
                      <IconHourglassHigh size={16} />
                    </ActionIcon>
                  </Tooltip>
                  {/* The first status can't go up, nor the last down: their button is hidden,
                      but keeps its space so the buttons stay lined up. */}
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
                    style={{ visibility: index === shown.length - 1 ? "hidden" : undefined }}
                    onClick={() => move(status, 1)}
                    aria-label={`Move ${status.label} down`}
                  >
                    <IconChevronDown size={16} />
                  </ActionIcon>
                </Group>
              )}
            </ListRow>
          );
        })}
      </ListCard>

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
