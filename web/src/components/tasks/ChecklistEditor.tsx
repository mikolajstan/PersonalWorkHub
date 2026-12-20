import { Checkbox, CloseButton, Group, Stack, TextInput } from "@mantine/core";
import type { ChecklistItem } from "@workhub/shared";
import {
  useAddChecklistItem,
  useDeleteChecklistItem,
  useUpdateChecklistItem,
} from "../../api/tasks";
import { useDraft } from "../../lib/useDraft";
import classes from "../inline-edit.module.css";
import { inlinePencil } from "../EditableText";
import { droppedPosition, SortableList } from "../SortableList";
import { AddStepButton } from "./AddStepButton";

/** A task's checklist: steps to tick, rename, remove, add and drag into another order. */
export function ChecklistEditor({ taskId, items }: { taskId: number; items: ChecklistItem[] }) {
  const addItem = useAddChecklistItem();
  const updateItem = useUpdateChecklistItem();

  return (
    <Stack gap={2}>
      <SortableList
        items={items}
        gap={2}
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

function ChecklistLine({ item }: { item: ChecklistItem }) {
  const updateItem = useUpdateChecklistItem();
  const deleteItem = useDeleteChecklistItem();
  const [draft, setDraft] = useDraft(item.text);

  function saveText() {
    const trimmed = draft.trim();
    if (!trimmed) setDraft(item.text);
    else if (trimmed !== item.text) updateItem.mutate({ id: item.id, text: trimmed });
  }

  return (
    <Group gap="xs" wrap="nowrap">
      <Checkbox
        checked={item.done}
        onChange={(event) => updateItem.mutate({ id: item.id, done: event.currentTarget.checked })}
        aria-label={item.done ? "Untick step" : "Tick step"}
      />
      <TextInput
        variant="unstyled"
        classNames={{ wrapper: classes.inline }}
        size="sm"
        style={{ flex: 1 }}
        styles={{
          input: {
            textDecoration: item.done ? "line-through" : undefined,
            color: item.done ? "var(--mantine-color-dimmed)" : undefined,
          },
        }}
        value={draft}
        onChange={(event) => setDraft(event.currentTarget.value)}
        onBlur={saveText}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
        aria-label="Checklist step"
        {...inlinePencil}
      />
      <CloseButton size="sm" onClick={() => deleteItem.mutate(item.id)} aria-label="Remove step" />
    </Group>
  );
}
