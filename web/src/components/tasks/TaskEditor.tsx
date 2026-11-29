import {
  ActionIcon,
  Anchor,
  Badge,
  Button,
  Divider,
  Group,
  Select,
  Stack,
  TagsInput,
  Text,
  Textarea,
  TextInput,
  Title,
} from "@mantine/core";
import { DatePickerInput, DateTimePicker } from "@mantine/dates";
import {
  IconAlertTriangle,
  IconArrowBackUp,
  IconBell,
  IconCalendar,
  IconExternalLink,
  IconPencil,
  IconX,
} from "@tabler/icons-react";
import {
  CLOSED_TASK_STATUSES,
  TASK_PRIORITIES,
  TASK_PRIORITY_LABELS,
  type TaskDetail,
  type TaskPriority,
  type TaskUpdate,
} from "@workhub/shared";
import dayjs from "dayjs";
import { useState, type ReactNode } from "react";
import { useTags } from "../../api/tags";
import { useUpdateTask } from "../../api/tasks";
import { formatDateTime, fromNow } from "../../lib/format";
import { useDraft } from "../../lib/useDraft";
import { EditableText } from "../EditableText";
import { Markdown } from "../Markdown";
import { ChecklistEditor } from "./ChecklistEditor";
import { ClientProjectPicker } from "./ClientProjectPicker";
import { QuickAddTask } from "./QuickAddTask";
import { StatusMenu } from "./StatusMenu";
import { TaskHistory } from "./TaskHistory";
import { TaskRow } from "./TaskRow";
import { useOpenTask } from "./useOpenTask";

/**
 * Everything about one task, editable in place. Each change is saved as soon as you make it
 * (text fields when you leave them), so there's no Save button.
 */
export function TaskEditor({ task }: { task: TaskDetail }) {
  const updateTask = useUpdateTask();
  const save = (changes: TaskUpdate) => updateTask.mutate({ id: task.id, ...changes });
  const { openTask } = useOpenTask();
  const tags = useTags();
  const closed = CLOSED_TASK_STATUSES.includes(task.status);

  return (
    <Stack gap="lg">
      <Stack gap={6}>
        {task.parent && (
          <Text size="xs" c="dimmed">
            Subtask of{" "}
            <Anchor size="xs" component="button" onClick={() => openTask(task.parent!.id)}>
              {task.parent.title}
            </Anchor>
          </Text>
        )}
        <EditableText
          value={task.title}
          onSave={(title) => updateTask.mutateAsync({ id: task.id, title })}
          fontSize="var(--mantine-font-size-xl)"
          aria-label="Task title"
        />
        <Group gap="xs">
          <StatusMenu status={task.status} onChange={(status) => save({ status })} />
          {task.isStuck && (
            <Badge color="red" variant="light" leftSection={<IconAlertTriangle size={12} />}>
              Stuck since {formatDateTime(task.statusChangedAt)}
            </Badge>
          )}
        </Group>
        <Timestamps task={task} />
      </Stack>

      <ClientProjectPicker
        clientId={task.clientId}
        clientName={task.clientName}
        projectId={task.projectId}
        projectName={task.projectName}
        onChange={save}
      />

      <Group grow align="flex-start">
        <Select
          label="Priority"
          data={TASK_PRIORITIES.map((p) => ({ value: p, label: TASK_PRIORITY_LABELS[p] }))}
          value={task.priority}
          onChange={(value) => value && save({ priority: value as TaskPriority })}
          allowDeselect={false}
        />
        <DatePickerInput
          label="Due date"
          placeholder="No due date"
          leftSection={<IconCalendar size={16} />}
          value={task.dueDate}
          onChange={(dueDate) => save({ dueDate })}
          valueFormat="D MMM YYYY"
          clearable
        />
      </Group>

      <DateTimePicker
        label="Alert"
        description="Notifications for alerts arrive in the next update; the time is already saved."
        placeholder="No alert"
        leftSection={<IconBell size={16} />}
        value={task.remindAt ? dayjs(task.remindAt).format("YYYY-MM-DD HH:mm:ss") : null}
        onChange={(value) => save({ remindAt: value ? dayjs(value).toISOString() : null })}
        valueFormat="D MMM YYYY, HH:mm"
        clearable
      />

      <TagsInput
        label="Tags"
        placeholder="Add a tag and press Enter"
        data={(tags.data ?? []).map((tag) => tag.name)}
        value={task.tags.map((tag) => tag.name)}
        onChange={(names) => save({ tags: names })}
        clearable
      />

      <LinkField url={task.externalUrl} onSave={(externalUrl) => save({ externalUrl })} />

      <Section title="Notes">
        <NotesField notes={task.notes} onSave={(notes) => save({ notes })} />
      </Section>

      <Section title={`Checklist ${progress(task.checklistProgress)}`}>
        <ChecklistEditor taskId={task.id} items={task.checklist} />
      </Section>

      {task.parentId === null && (
        <Section title={`Subtasks ${progress(task.subtaskProgress)}`}>
          <Stack gap={6}>
            {task.subtasks.map((subtask) => (
              <TaskRow key={subtask.id} task={subtask} hideClient hideProject />
            ))}
            <QuickAddTask defaults={{ parentId: task.id }} placeholder="Add a subtask…" />
          </Stack>
        </Section>
      )}

      <Section title="History">
        <TaskHistory events={task.events} />
      </Section>

      <Divider />
      <Group justify="space-between">
        <Text size="xs" c="dimmed">
          Tasks are never deleted. Cancel a task you don't need.
        </Text>
        {closed ? (
          <Button
            variant="default"
            leftSection={<IconArrowBackUp size={16} />}
            onClick={() => save({ status: "todo" })}
          >
            Reopen
          </Button>
        ) : (
          <Button
            variant="default"
            color="red"
            leftSection={<IconX size={16} />}
            onClick={() => save({ status: "cancelled" })}
          >
            Cancel task
          </Button>
        )}
      </Group>
    </Stack>
  );
}

const progress = ({ done, total }: { done: number; total: number }) =>
  total > 0 ? `(${done}/${total})` : "";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Stack gap="xs">
      <Title order={6} c="dimmed" tt="uppercase" fz="xs">
        {title}
      </Title>
      {children}
    </Stack>
  );
}

function Timestamps({ task }: { task: TaskDetail }) {
  const parts = [
    `Created ${formatDateTime(task.createdAt)}`,
    task.startedAt && `started ${formatDateTime(task.startedAt)}`,
    task.endedAt && `ended ${formatDateTime(task.endedAt)}`,
  ].filter(Boolean);
  return (
    <Text size="xs" c="dimmed">
      {parts.join(", ")}. In this status since {fromNow(task.statusChangedAt)}.
    </Text>
  );
}

function LinkField({ url, onSave }: { url: string | null; onSave: (url: string | null) => void }) {
  const [draft, setDraft] = useDraft(url ?? "");
  return (
    <TextInput
      label="Link to the task in the CRM"
      placeholder="https://…"
      value={draft}
      onChange={(event) => setDraft(event.currentTarget.value)}
      onBlur={() => {
        const value = draft.trim() || null;
        if (value !== url) onSave(value);
      }}
      rightSection={
        url ? (
          <ActionIcon
            component="a"
            href={url}
            target="_blank"
            rel="noreferrer"
            variant="subtle"
            aria-label="Open link"
          >
            <IconExternalLink size={16} />
          </ActionIcon>
        ) : null
      }
    />
  );
}

function NotesField({
  notes,
  onSave,
}: {
  notes: string | null;
  onSave: (notes: string | null) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useDraft(notes ?? "");

  if (!editing) {
    return notes ? (
      <Stack gap={4}>
        <Markdown>{notes}</Markdown>
        <Button
          variant="subtle"
          size="compact-xs"
          leftSection={<IconPencil size={12} />}
          onClick={() => setEditing(true)}
          w="fit-content"
        >
          Edit notes
        </Button>
      </Stack>
    ) : (
      <Button variant="light" size="xs" onClick={() => setEditing(true)} w="fit-content">
        Add notes
      </Button>
    );
  }

  return (
    <Textarea
      autosize
      minRows={4}
      autoFocus
      placeholder="What needs to be done, and how. Markdown works: **bold**, lists, links…"
      value={draft}
      onChange={(event) => setDraft(event.currentTarget.value)}
      onBlur={() => {
        setEditing(false);
        const value = draft.trim() ? draft : null;
        if (value !== notes) onSave(value);
      }}
      description="Saved when you click outside the box."
    />
  );
}
