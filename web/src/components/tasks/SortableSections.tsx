import { Stack } from "@mantine/core";
import {
  closestCenter,
  DndContext,
  MouseSensor,
  pointerWithin,
  TouchSensor,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
} from "@dnd-kit/core";
import { restrictToVerticalAxis } from "@dnd-kit/modifiers";
import {
  arrayMove,
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { ReactNode } from "react";
import { SectionDragContext } from "./sectionDrag";

/**
 * Sections differ a lot in height, so the one under the pointer is the target; between two
 * sections, the nearest.
 */
const underPointer: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length > 0 ? hits : closestCenter(args);
};

/**
 * The task panel's sections, dragged to another place by their titles. A click still folds and
 * unfolds: a drag only starts once the mouse has moved, or after a press and hold on a touch
 * screen (so a swipe still scrolls).
 */
export function SortableSections<Id extends string>({
  sections,
  onReorder,
}: {
  sections: { id: Id; content: ReactNode }[];
  onReorder: (ids: Id[]) => void;
}) {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
  );
  const ids = sections.map((section) => section.id);

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    onReorder(arrayMove(ids, ids.indexOf(active.id as Id), ids.indexOf(over.id as Id)));
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={underPointer}
      modifiers={[restrictToVerticalAxis]}
      onDragEnd={onDragEnd}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <Stack gap="lg">
          {sections.map((section) => (
            <Section key={section.id} id={section.id}>
              {section.content}
            </Section>
          ))}
        </Stack>
      </SortableContext>
    </DndContext>
  );
}

function Section({ id, children }: { id: string; children: ReactNode }) {
  const { listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id });
  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Translate.toString(transform),
        transition,
        opacity: isDragging ? 0.6 : undefined,
        position: "relative",
        zIndex: isDragging ? 1 : undefined,
      }}
    >
      <SectionDragContext.Provider value={{ ref: setActivatorNodeRef, listeners }}>
        {children}
      </SectionDragContext.Provider>
    </div>
  );
}
