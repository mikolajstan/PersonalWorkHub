import { Checkbox, CloseButton, Group, Stack } from "@mantine/core";
import type { ChecklistItem } from "@workhub/shared";
import {
  useAddChecklistItem,
  useDeleteChecklistItem,
  useUpdateChecklistItem,
} from "../../api/tasks";
import { EditableText } from "../EditableText";
import { droppedPosition, SortableList } from "../SortableList";
import { AddStepButton } from "./AddStepButton";
import { KEEP_PANEL_ON_ESCAPE } from "./keepPanel";

/** A task's checklist: steps to tick, rename, remove, add and drag into another order. */
export function ChecklistEditor({ taskId, items }: { taskId: number; items: ChecklistItem[] }) {
  const addItem = useAddChecklistItem();
  const updateItem = useUpdateChecklistItem();

  return (
    <Stack gap={2}>
      <SortableList
        items={items}
        gap={2}
        gripTop={3}
        onReorder={(next, item) =>
          updateItem.mutate({ id: item.id, position: droppedPosition(next, item) })
        }
        gripLabel={(item) => `Drag the step "${item.text}" to reorder it`}
      >
        {(item) => <ChecklistLine item={item} />}
      </SortableList>
      <AddStepButton onAdd={(text) => addItem.mutate({ taskId, text })} />
    </Stack>
  );
}

/**
 * One step: its box to tick, its text edited in place, and a button to remove it. A long step wraps
 * onto more lines, so the whole of it can be read without clicking in and scrolling.
 */
function ChecklistLine({ item }: { item: ChecklistItem }) {
  const updateItem = useUpdateChecklistItem();
  const deleteItem = useDeleteChecklistItem();

  return (
    <Group gap="xs" wrap="nowrap" align="flex-start">
      <Checkbox
        mt={4}
        checked={item.done}
        onChange={(event) => updateItem.mutate({ id: item.id, done: event.currentTarget.checked })}
        aria-label={item.done ? "Untick step" : "Tick step"}
      />
      <EditableText
        size="sm"
        style={{ flex: 1 }}
        fontWeight={400}
        inputStyle={{
          paddingBlock: 4,
          textDecoration: item.done ? "line-through" : undefined,
          color: item.done ? "var(--mantine-color-dimmed)" : undefined,
        }}
        value={item.text}
        onSave={(text) => updateItem.mutateAsync({ id: item.id, text })}
        aria-label="Checklist step"
        {...KEEP_PANEL_ON_ESCAPE}
      />
      <CloseButton
        mt={3}
        size="sm"
        onClick={() => deleteItem.mutate(item.id)}
        aria-label="Remove step"
      />
    </Group>
  );
}
