import { ActionIcon, Box, Group } from "@mantine/core";
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { restrictToParentElement, restrictToVerticalAxis } from "@dnd-kit/modifiers";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { IconGripVertical } from "@tabler/icons-react";
import { useState, type ReactNode } from "react";

/** The room a row's grip takes beside it, for a box above or under the list to be as wide. */
export const GRIP_ROOM = 26;

interface SortableListProps<T extends { id: number }> {
  items: T[];
  /** The items in their new order, after one (`moved`) was dropped somewhere else. */
  onReorder: (items: T[], moved: T) => void;
  /** One item's row. The grip to drag it by is put before it. */
  children: (item: T) => ReactNode;
  /** Items that can't be dragged (e.g. deleted ones): no grip. */
  locked?: (item: T) => boolean;
  /** Says what dragging the item does, for screen readers, e.g. "Drag SEO to reorder it". */
  gripLabel: (item: T) => string;
  /** Space between the rows, as in Mantine's Stack. */
  gap?: number | string;
  /**
   * Puts the grip at the top of its row, this many pixels down, rather than in the middle: for
   * rows that can grow onto more lines (a long checklist step), so the grip stays level with the
   * first line and what sits there (the step's checkbox).
   */
  gripTop?: number;
  /** Puts the grip after its row rather than before it. */
  gripRight?: boolean;
}

/**
 * A list whose rows can be reordered by dragging their grip (⋮⋮), with the mouse, by touch, or
 * from the keyboard (Tab to the grip, Space, the arrow keys, Space again). The same pattern for
 * every hand-ordered list in the app: groups and tags in Settings, checklist steps, notes and
 * passport details. Task statuses and task lists have their own, as they move between sections.
 *
 * The new order shows at once and stays until the items come back from the server.
 */
export function SortableList<T extends { id: number }>({
  items,
  onReorder,
  children,
  locked,
  gripLabel,
  gap = 6,
  gripTop,
  gripRight,
}: SortableListProps<T>) {
  // The order just dropped, kept with the order the items had then: once they come back in
  // another order (the saved one), the list follows them again.
  const order = items.map((item) => item.id).join(",");
  const [dropped, setDropped] = useState<{ from: string; ids: number[] } | null>(null);
  const byId = new Map(items.map((item) => [item.id, item]));
  const shown =
    dropped?.from === order &&
    dropped.ids.length === items.length &&
    dropped.ids.every((id) => byId.has(id))
      ? dropped.ids.map((id) => byId.get(id)!)
      : items;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const from = shown.findIndex((item) => item.id === active.id);
    const to = shown.findIndex((item) => item.id === over.id);
    if (from === -1 || to === -1) return;
    const next = arrayMove(shown, from, to);
    setDropped({ from: order, ids: next.map((item) => item.id) });
    onReorder(next, shown[from]!);
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[restrictToVerticalAxis, restrictToParentElement]}
      onDragEnd={onDragEnd}
    >
      <SortableContext items={shown.map((item) => item.id)} strategy={verticalListSortingStrategy}>
        <Box style={{ display: "flex", flexDirection: "column", gap }}>
          {shown.map((item) => (
            <SortableItem
              key={item.id}
              id={item.id}
              locked={locked?.(item) ?? false}
              label={gripLabel(item)}
              top={gripTop}
              right={gripRight ?? false}
            >
              {children(item)}
            </SortableItem>
          ))}
        </Box>
      </SortableContext>
    </DndContext>
  );
}

function SortableItem({
  id,
  locked,
  label,
  top,
  right,
  children,
}: {
  id: number;
  locked: boolean;
  label: string;
  top: number | undefined;
  right: boolean;
  children: ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
    disabled: locked,
  });
  const grip = (
    <ActionIcon
      variant="subtle"
      color="gray"
      size="sm"
      mt={top}
      style={{
        cursor: "grab",
        touchAction: "none",
        visibility: locked ? "hidden" : undefined,
        flexShrink: 0,
      }}
      aria-label={label}
      {...attributes}
      {...listeners}
    >
      <IconGripVertical size={16} />
    </ActionIcon>
  );
  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Translate.toString(transform),
        transition,
        opacity: isDragging ? 0.5 : undefined,
        position: "relative",
        zIndex: isDragging ? 1 : undefined,
      }}
    >
      <Group gap={4} wrap="nowrap" align={top === undefined ? "center" : "flex-start"}>
        {!right && grip}
        <Box style={{ flex: 1, minWidth: 0 }}>{children}</Box>
        {right && grip}
      </Group>
    </div>
  );
}

/**
 * A position for an item dropped between two others, for lists whose positions are decimals
 * (tags, checklist steps, notes): halfway between its new neighbours, so only the moved item is
 * saved.
 */
export function droppedPosition<T extends { id: number; position: number }>(
  items: T[],
  moved: T,
): number {
  const index = items.findIndex((item) => item.id === moved.id);
  return positionBetween(items[index - 1]?.position, items[index + 1]?.position);
}

function positionBetween(before: number | undefined, after: number | undefined): number {
  if (before === undefined && after === undefined) return 1;
  if (before === undefined) return after! - 1;
  if (after === undefined) return before + 1;
  return (before + after) / 2;
}
