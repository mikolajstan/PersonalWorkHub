import { Checkbox, CloseButton, Group, Stack, TextInput } from "@mantine/core";
import type { ChecklistItem } from "@workhub/shared";
import { useState } from "react";
import {
  useAddChecklistItem,
  useDeleteChecklistItem,
  useUpdateChecklistItem,
} from "../../api/tasks";
import { useDraft } from "../../lib/useDraft";
import classes from "../inline-edit.module.css";

export function ChecklistEditor({ taskId, items }: { taskId: number; items: ChecklistItem[] }) {
  const addItem = useAddChecklistItem();
  const [text, setText] = useState("");

  function add() {
    const trimmed = text.trim();
    if (trimmed) addItem.mutate({ taskId, text: trimmed }, { onSuccess: () => setText("") });
  }

  return (
    <Stack gap={2}>
      {items.map((item) => (
        <ChecklistLine key={item.id} item={item} />
      ))}
      <TextInput
        size="xs"
        mt={4}
        placeholder="Add a step and press Enter"
        value={text}
        onChange={(event) => setText(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") add();
        }}
        aria-label="New checklist step"
      />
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
      />
      <CloseButton size="sm" onClick={() => deleteItem.mutate(item.id)} aria-label="Remove step" />
    </Group>
  );
}
