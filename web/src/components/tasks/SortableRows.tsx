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
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Box, Tooltip } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconGripVertical } from "@tabler/icons-react";
import { moveTask, type Task } from "@workhub/shared";
import type { ComponentProps } from "react";
import classes from "./TaskList.module.css";
import { HANDLE_WIDTH, TaskRow } from "./TaskRow";

type RowProps = Omit<ComponentProps<typeof TaskRow>, "task" | "dragHandle">;

interface SortableRowsProps {
  /** One section of the list, in the list's order (priority, due date, then the dragged order). */
  tasks: Task[];
  /** The row's props besides the task, per task. */
  rowProps: (task: Task) => RowProps;
  /** A task was dropped somewhere it may go: the section in its new order, and the API's ids. */
  onMove: (tasks: Task[], ids: number[]) => void;
}

/**
 * The rows of one section of a task list, which can be reordered by dragging a row's handle (or
 * focusing it and using Space and the arrow keys). A task only moves among the tasks with the
 * same priority and due date (moveTask): dropped further, it stops at the edge, and says why.
 * Subtasks listed on their own keep their parent's order, so they have no handle.
 */
export function SortableRows({ tasks, rowProps, onMove }: SortableRowsProps) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function dragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const from = tasks.findIndex((task) => task.id === active.id);
    const to = tasks.findIndex((task) => task.id === over.id);
    if (from < 0 || to < 0) return;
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
          <SortableRow key={task.id} task={task} {...rowProps(task)} />
        ))}
      </SortableContext>
    </DndContext>
  );
}

function SortableRow({ task, ...props }: RowProps & { task: Task }) {
  const subtask = task.parentId !== null;
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: task.id, disabled: subtask });

  const handle = subtask ? (
    <Box w={HANDLE_WIDTH} style={{ flexShrink: 0 }} />
  ) : (
    <Tooltip label="Drag to reorder" openDelay={600}>
      <button
        type="button"
        ref={setActivatorNodeRef}
        className={classes.handle}
        {...attributes}
        {...listeners}
        aria-label={`Move #${task.id} ${task.title}`}
      >
        <IconGripVertical size={14} />
      </button>
    </Tooltip>
  );

  return (
    <div
      ref={setNodeRef}
      className={isDragging ? classes.dragging : undefined}
      style={{ transform: CSS.Translate.toString(transform), transition }}
    >
      <TaskRow task={task} dragHandle={handle} {...props} />
    </div>
  );
}
