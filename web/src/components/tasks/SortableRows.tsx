import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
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
import { notifications } from "@mantine/notifications";
import { moveTask, type Task } from "@workhub/shared";
import type { ComponentProps, HTMLAttributes, SyntheticEvent } from "react";
import classes from "./TaskList.module.css";
import { TaskRow } from "./TaskRow";

type RowProps = Omit<ComponentProps<typeof TaskRow>, "task" | "drag">;

interface SortableRowsProps {
  /** One section of the list, in the list's order (priority, due date, then the dragged order). */
  tasks: Task[];
  /** The row's props besides the task, per task. */
  rowProps: (task: Task) => RowProps;
  /** A task was dropped somewhere it may go: the section in its new order, and the API's ids. */
  onMove: (tasks: Task[], ids: number[]) => void;
  /**
   * The subtasks of one task, in their order (its panel's, and under it in a list): they move
   * freely, since nothing else sorts them.
   */
  subtasks?: boolean;
  /**
   * The list is in an order of its own, which nothing else sorts (My day): every row moves freely,
   * subtasks listed on their own too. A task's subtasks are `free` already.
   */
  free?: boolean;
}

/**
 * The rows of one section of a task list, which can be reordered by dragging a row from anywhere on
 * it (#64), or by focusing the row (Tab) and using Space and the arrow keys. A task only moves among the tasks
 * with the same priority and due date (moveTask): dropped further, it stops at the edge, and says
 * why. Subtasks listed on their own keep their parent's order, so they don't move; a task's subtasks
 * (under it in a list, or in its panel) are reordered among themselves (`subtasks`). There's no
 * grip: a row lights up under the pointer, like any task row.
 *
 * With a mouse, a drag starts once the pointer has moved a few pixels, so a click still opens the
 * task or presses a button in the row; after a drag the click is swallowed (dnd-kit). On a touch
 * screen the row is pressed and held first, so a swipe still scrolls the list.
 */
export function SortableRows({
  tasks,
  rowProps,
  onMove,
  subtasks = false,
  free = subtasks,
}: SortableRowsProps) {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
    // Space picks a row up; Enter is left to open it (the default starts on either).
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space", "Enter", "Tab"] },
    }),
  );

  function dragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const from = tasks.findIndex((task) => task.id === active.id);
    const to = tasks.findIndex((task) => task.id === over.id);
    if (from < 0 || to < 0) return;
    if (free) {
      const moved = arrayMove(tasks, from, to);
      onMove(
        moved,
        moved.map((task) => task.id),
      );
      return;
    }
    const move = moveTask(tasks, from, to);
    if (move.stopped) {
      notifications.show({
        color: "gray",
        message:
          move.stopped === "up"
            ? "It stays below the tasks with a higher priority or an earlier due date."
            : "It stays above the tasks with a lower priority or a later due date.",
      });
    }
    if (move.ids.length > 0) onMove(move.tasks, move.ids);
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[restrictToVerticalAxis, restrictToParentElement]}
      onDragEnd={dragEnd}
    >
      <SortableContext items={tasks.map((task) => task.id)} strategy={verticalListSortingStrategy}>
        {tasks.map((task) => (
          <SortableRow
            key={task.id}
            task={task}
            // Subtasks listed on their own, among top-level tasks, keep their parent's order.
            fixed={!free && task.parentId !== null}
            {...rowProps(task)}
          />
        ))}
      </SortableContext>
    </DndContext>
  );
}

function SortableRow({ task, fixed, ...props }: RowProps & { task: Task; fixed: boolean }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: task.id, disabled: fixed });

  return (
    <div
      ref={setNodeRef}
      className={isDragging ? classes.dragging : undefined}
      style={{ transform: CSS.Translate.toString(transform), transition }}
    >
      <TaskRow
        task={task}
        drag={
          fixed
            ? undefined
            : {
                // The row is what the keyboard moves: it takes focus, and Space starts.
                props: { ...attributes, ...ownEventsOnly(listeners) },
                ref: setActivatorNodeRef,
              }
        }
        {...props}
      />
    </div>
  );
}

type Listeners = ReturnType<typeof useSortable>["listeners"];

/**
 * The drag's listeners, for the whole row, but only for events from the row itself. React passes
 * on events from a menu or popover the row opened (they're its children in React, though not on
 * the page), and moving the pointer a little while picking a menu item mustn't drag the row. The
 * keyboard sensor only starts from the row itself (the drag's activator), not from a button in it.
 */
function ownEventsOnly(listeners: Listeners): HTMLAttributes<HTMLElement> | undefined {
  if (!listeners) return undefined;
  return Object.fromEntries(
    Object.entries(listeners).map(([name, listener]) => [
      name,
      (event: SyntheticEvent<HTMLElement>) => {
        if (event.currentTarget.contains(event.target as Node)) listener(event);
      },
    ]),
  );
}
