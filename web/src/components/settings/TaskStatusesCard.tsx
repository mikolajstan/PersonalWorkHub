import {
  ActionIcon,
  Box,
  Button,
  Group,
  Modal,
  Paper,
  Select,
  Stack,
  Text,
  Tooltip,
} from "@mantine/core";
import {
  closestCorners,
  pointerWithin,
  type CollisionDetection,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { notifications } from "@mantine/notifications";
import { IconGripVertical, IconHourglassHigh, IconStar, IconStarFilled } from "@tabler/icons-react";
import {
  STATUS_CATEGORIES,
  STATUS_CATEGORY_LABELS,
  type StatusCategory,
  type TaskStatusDefinition,
} from "@workhub/shared";
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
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

/** What each kind of status means to the app, in the legend and the New status pop-up. */
const KIND_MEANINGS: Record<StatusCategory, string> = {
  todo: "open, not started yet",
  in_progress: "open and being worked on; the first move here sets the start date",
  waiting: "open, but waiting for someone else, such as a client's reply",
  done: "closed and finished; sets the end date and counts as done on the dashboard",
  cancelled: "closed without being done; sets the end date, doesn't count as done",
};

/** What's under the pointer first (a row, else a kind's box); else the nearest, for the keyboard. */
const collisions: CollisionDetection = (args) => {
  const under = pointerWithin(args);
  if (under.length === 0) return closestCorners(args);
  // A row wins over the box it sits in, so a drop on a row takes its place.
  const row = under.find((collision) => typeof collision.id === "number");
  return row ? [row] : under;
};

/** Whether statuses of a kind count for stuck when nothing says otherwise. */
const stuckByDefault = (category: StatusCategory) =>
  category === "in_progress" || category === "waiting";

/** The drop box of a kind has this id; a status's row has the status's id (a number). */
const kindBoxId = (category: StatusCategory) => `kind:${category}`;

/** Why a status can't move to another kind, or null when it can. */
function lockedReason(status: TaskStatusDefinition): string | null {
  if (status.taskCount > 0)
    return `Tasks have the status "${status.label}", so it stays in its kind. Add a new status instead.`;
  if (status.isDefault)
    return `"${status.label}" has the star, so it stays in its kind. Star another status first.`;
  return null;
}

/** What the icons on each row mean, behind the "i" next to the card's title. */
function Legend() {
  const line = (icon: ReactNode, text: ReactNode) => (
    <Group gap={8} wrap="nowrap" align="flex-start">
      <Box mt={2} style={{ flexShrink: 0 }}>
        {icon}
      </Box>
      <Text size="xs">– {text}</Text>
    </Group>
  );
  return (
    <Stack gap={6}>
      {line(
        <IconStarFilled size={14} color="var(--mantine-color-yellow-5)" />,
        "marks the status each kind starts with (new tasks, the done circle, Reopen, Cancel task).",
      )}
      {line(
        <IconHourglassHigh size={14} color="var(--mantine-color-red-5)" />,
        "the status counts for stuck: a task left in it too long shows as stuck. A status moved to another kind takes that kind's usual mark.",
      )}
      {line(
        <IconGripVertical size={14} />,
        "drag to reorder, or into another kind's box. A status that tasks have, or that has the star, stays in its kind.",
      )}
      <Text size="xs" fw={600} mt={4}>
        Kinds
      </Text>
      {STATUS_CATEGORIES.map((category) => (
        <Text key={category} size="xs">
          <b>{STATUS_CATEGORY_LABELS[category]}</b>: {KIND_MEANINGS[category]}.
        </Text>
      ))}
    </Stack>
  );
}

/**
 * The statuses a task can have, in one box per kind (category): the kind decides what a status
 * means to the app (open or closed, started, done). Rename, recolour, add and delete statuses
 * here; drag one to reorder it, or into another kind's box to move it there.
 */
export function TaskStatusesCard() {
  const [showDeleted, setShowDeleted] = useState(false);
  const [adding, setAdding] = useState(false);
  const [newCategory, setNewCategory] = useState<StatusCategory>("in_progress");
  const [deleting, setDeleting] = useState<TaskStatusDefinition | null>(null);
  const [dragged, setDragged] = useState<TaskStatusDefinition | null>(null);
  const [overKind, setOverKind] = useState<StatusCategory | null>(null);
  // The order just dropped, shown until the list comes back from the server.
  const [dropped, setDropped] = useState<TaskStatusDefinition[] | null>(null);
  const list = useTaskStatusList();
  const createStatus = useCreateTaskStatus();
  const updateStatus = useUpdateTaskStatus();
  const retireStatus = useRetireTaskStatus();
  const restoreStatus = useRestoreTaskStatus();
  useEffect(() => setDropped(null), [list.data]);

  const all = dropped ?? list.data ?? [];
  const active = all.filter((status) => !status.deletedAt);
  const shown = showDeleted ? all : active;
  const ofKind = (category: StatusCategory) =>
    shown.filter((status) => status.category === category);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  /** The kind a drop target belongs to: a kind's box, or a status's row inside one. */
  function kindOf(id: string | number | undefined): StatusCategory | null {
    if (id === undefined) return null;
    if (typeof id === "string" && id.startsWith("kind:")) return id.slice(5) as StatusCategory;
    return all.find((status) => status.id === id)?.category ?? null;
  }

  function onDragStart(event: DragStartEvent) {
    setDragged(all.find((status) => status.id === event.active.id) ?? null);
  }

  function onDragOver(event: DragOverEvent) {
    setOverKind(kindOf(event.over?.id));
  }

  /**
   * Puts the dropped status in its new place: the whole list is numbered again in the order shown
   * (kind by kind), and only the statuses whose place or kind changed are saved.
   */
  function onDragEnd(event: DragEndEvent) {
    setDragged(null);
    setOverKind(null);
    const status = all.find((other) => other.id === event.active.id);
    const target = kindOf(event.over?.id);
    if (!status || !target || event.over?.id === status.id) return;

    if (target !== status.category) {
      const reason = lockedReason(status);
      if (reason) {
        notifications.show({ color: "yellow", message: reason });
        return;
      }
    }

    const moved = { ...status, category: target };
    const kinds = STATUS_CATEGORIES.map((category) => {
      const rows = all.filter((other) => other.category === category && other.id !== status.id);
      if (category !== target) return rows;
      // Dropped on a row: it takes that row's place. Dropped on the box: it goes last.
      const at = rows.findIndex((other) => other.id === event.over?.id);
      const index =
        at === -1
          ? rows.length
          : at +
            (status.category === target && all.indexOf(status) < all.indexOf(rows[at]!) ? 1 : 0);
      return [...rows.slice(0, index), moved, ...rows.slice(index)];
    });
    const ordered = kinds.flat().map((other, index) => ({ ...other, position: index + 1 }));
    setDropped(ordered);
    for (const next of ordered) {
      const before = all.find((other) => other.id === next.id)!;
      const kindChanged = next.category !== before.category;
      if (!kindChanged && next.position === before.position) continue;
      updateStatus.mutate({
        id: next.id,
        position: next.position,
        ...(kindChanged
          ? { category: next.category, countsForStuck: stuckByDefault(next.category) }
          : {}),
      });
    }
  }

  const restore = (status: TaskStatusDefinition) => restoreStatus.mutate(status.id);

  function retire(status: TaskStatusDefinition, moveTasksTo?: string) {
    retireStatus.mutate(
      { id: status.id, moveTasksTo },
      { onSuccess: () => notifyDeleted(`Status "${status.label}"`, () => restore(status)) },
    );
  }

  const row = (status: TaskStatusDefinition) => {
    const kind = STATUS_CATEGORY_LABELS[status.category];
    return (
      <ListRow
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
            <Tooltip label={status.countsForStuck ? "Counts for stuck" : "Doesn't count for stuck"}>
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
          </Group>
        )}
      </ListRow>
    );
  };

  // A box turns blue while a status that may go there is dragged over it, red when it may not.
  const boxState = (category: StatusCategory) =>
    !dragged || overKind !== category || dragged.category === category
      ? null
      : lockedReason(dragged)
        ? "refused"
        : "accepted";

  return (
    <>
      <ListCard
        title="Task statuses"
        description="Grouped by kind, which decides what a status means to the app. Drag a status to reorder it or move it to another kind."
        help={<Legend />}
        loading={!list.data}
        emptyText="No statuses."
        showDeleted={showDeleted}
        onShowDeletedChange={setShowDeleted}
        addLabel="Add status"
        onAddClick={() => setAdding(true)}
      >
        {list.data && [
          <DndContext
            key="kinds"
            sensors={sensors}
            collisionDetection={collisions}
            onDragStart={onDragStart}
            onDragOver={onDragOver}
            onDragEnd={onDragEnd}
            onDragCancel={() => {
              setDragged(null);
              setOverKind(null);
            }}
          >
            <Stack gap="sm">
              {STATUS_CATEGORIES.map((category) => (
                <KindBox key={category} category={category} state={boxState(category)}>
                  <SortableContext
                    items={ofKind(category).map((status) => status.id)}
                    strategy={verticalListSortingStrategy}
                  >
                    {ofKind(category).map((status) => (
                      <SortableStatus key={status.id} status={status}>
                        {row(status)}
                      </SortableStatus>
                    ))}
                  </SortableContext>
                </KindBox>
              ))}
            </Stack>
            {/* In the body: the Liquid Glass look blurs the card, which would make the floating
                row's position relative to the card instead of the window. */}
            {createPortal(
              <DragOverlay>
                {dragged && (
                  <Paper withBorder radius="sm" px="xs" py={6} shadow="md">
                    <Group gap="xs" wrap="nowrap">
                      <IconGripVertical size={16} />
                      <Text size="sm" fw={600}>
                        {dragged.label}
                      </Text>
                    </Group>
                  </Paper>
                )}
              </DragOverlay>,
              document.body,
            )}
          </DndContext>,
        ]}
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
          description={`${STATUS_CATEGORY_LABELS[newCategory]}: ${KIND_MEANINGS[newCategory]}.`}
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

/** One kind's box, labelled with its name, that statuses can be dropped into. */
function KindBox({
  category,
  state,
  children,
}: {
  category: StatusCategory;
  state: "accepted" | "refused" | null;
  children: ReactNode;
}) {
  const { setNodeRef } = useDroppable({ id: kindBoxId(category) });
  const color =
    state === "accepted"
      ? "var(--mantine-color-blue-filled)"
      : state === "refused"
        ? "var(--mantine-color-red-filled)"
        : undefined;
  return (
    <Paper
      ref={setNodeRef}
      withBorder
      radius="md"
      p="xs"
      style={{ borderColor: color, borderStyle: state ? "dashed" : undefined }}
    >
      <Text size="xs" fw={700} tt="uppercase" c="dimmed" mb={6}>
        {STATUS_CATEGORY_LABELS[category]}
      </Text>
      <Stack gap={6} mih={36}>
        {children}
      </Stack>
    </Paper>
  );
}

/** A status's row with a light border and a grip to drag it by. */
function SortableStatus({
  status,
  children,
}: {
  status: TaskStatusDefinition;
  children: ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: status.id,
    disabled: Boolean(status.deletedAt),
  });
  return (
    <Paper
      ref={setNodeRef}
      withBorder
      radius="sm"
      px={6}
      py={4}
      style={{
        transform: CSS.Translate.toString(transform),
        transition,
        opacity: isDragging ? 0.4 : undefined,
      }}
    >
      <Group gap={4} wrap="nowrap" align="center">
        {!status.deletedAt && (
          <ActionIcon
            variant="subtle"
            color="gray"
            size="sm"
            style={{ cursor: "grab", touchAction: "none" }}
            aria-label={`Drag ${status.label} to reorder it or move it to another kind`}
            {...attributes}
            {...listeners}
          >
            <IconGripVertical size={16} />
          </ActionIcon>
        )}
        <Box style={{ flex: 1, minWidth: 0 }}>{children}</Box>
      </Group>
    </Paper>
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
