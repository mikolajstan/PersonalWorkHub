import { Button, Group, SimpleGrid, Stack, Text } from "@mantine/core";
import { DateTimePicker } from "@mantine/dates";
import { IconPencil } from "@tabler/icons-react";
import {
  CLOSED_TASK_STATUSES,
  TASK_DATE_LABELS,
  type TaskDateField,
  type TaskDetail,
  type TaskUpdate,
} from "@workhub/shared";
import dayjs from "dayjs";
import { useState } from "react";
import { formatDateTime, fromNow, PICKER_FORMAT } from "../../lib/format";
import { usePickerDraft } from "../../lib/usePickerDraft";
import { KEEP_PANEL_ON_ESCAPE } from "./keepPanel";

const toPicker = (iso: string | null) => (iso ? dayjs(iso).format(PICKER_FORMAT) : null);

/**
 * When the task was created, started and ended, and since when it's in its status. "Edit dates"
 * shows a picker for each, to correct them, e.g. for a task you add after you've already started
 * or finished it. Each correction is saved on its own and goes into the task's history.
 */
export function TaskDates({
  task,
  onChange,
}: {
  task: TaskDetail;
  onChange: (changes: TaskUpdate) => void;
}) {
  const [editing, setEditing] = useState(false);
  const closed = CLOSED_TASK_STATUSES.includes(task.status);
  const parts = [
    `Created ${formatDateTime(task.createdAt)}`,
    task.startedAt && `started ${formatDateTime(task.startedAt)}`,
    task.endedAt && `ended ${formatDateTime(task.endedAt)}`,
  ].filter(Boolean);

  // Each date must stay between its neighbours, and none can be in the future.
  const now = dayjs().format(PICKER_FORMAT);
  const fields: { field: TaskDateField; min?: string; max: string }[] = [
    { field: "createdAt", max: toPicker(task.startedAt ?? task.endedAt) ?? now },
    { field: "startedAt", min: toPicker(task.createdAt)!, max: toPicker(task.endedAt) ?? now },
    ...(closed
      ? [{ field: "endedAt" as const, min: toPicker(task.startedAt ?? task.createdAt)!, max: now }]
      : []),
  ];

  return (
    <Stack gap={6}>
      <Group gap={6} wrap="wrap">
        <Text size="xs" c="dimmed">
          {parts.join(", ")}. In this status since {fromNow(task.statusChangedAt)}.
        </Text>
        <Button
          variant="subtle"
          size="compact-xs"
          leftSection={<IconPencil size={12} />}
          onClick={() => setEditing((open) => !open)}
        >
          {editing ? "Done" : "Edit dates"}
        </Button>
      </Group>
      {editing && (
        <SimpleGrid cols={{ base: 1, xs: fields.length }} spacing="xs">
          {fields.map(({ field, min, max }) => (
            <DateField
              key={field}
              field={field}
              value={task[field]}
              min={min}
              max={max}
              // An empty start date opens on the end date, or now.
              suggest={() => toPicker(task.endedAt) ?? dayjs().format(PICKER_FORMAT)}
              onSave={(iso) => onChange({ [field]: iso })}
            />
          ))}
        </SimpleGrid>
      )}
    </Stack>
  );
}

function DateField(props: {
  field: TaskDateField;
  value: string | null;
  min?: string;
  max: string;
  suggest: () => string;
  onSave: (iso: string) => void;
}) {
  const { pickerProps, submitButtonProps } = usePickerDraft({
    saved: toPicker(props.value),
    suggest: props.suggest,
    // These dates can't be cleared here, so an empty value isn't saved.
    onSave: (value) => value && props.onSave(dayjs(value).toISOString()),
  });

  return (
    <DateTimePicker
      size="xs"
      label={TASK_DATE_LABELS[props.field]}
      placeholder={props.field === "startedAt" ? "Not started" : undefined}
      valueFormat="D MMM YYYY, HH:mm"
      minDate={props.min}
      maxDate={props.max}
      {...pickerProps}
      submitButtonProps={submitButtonProps}
      timePickerProps={{
        hoursInputProps: KEEP_PANEL_ON_ESCAPE,
        minutesInputProps: KEEP_PANEL_ON_ESCAPE,
      }}
    />
  );
}
