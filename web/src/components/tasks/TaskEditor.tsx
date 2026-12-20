import {
  ActionIcon,
  Anchor,
  Badge,
  Button,
  Divider,
  Group,
  Paper,
  Select,
  Stack,
  TagsInput,
  Text,
  Textarea,
  TextInput,
  Title,
} from "@mantine/core";
import {
  IconAlertTriangle,
  IconArrowBackUp,
  IconExternalLink,
  IconPencil,
  IconPlus,
  IconX,
} from "@tabler/icons-react";
import {
  isClosedCategory,
  TASK_PRIORITIES,
  TASK_PRIORITY_LABELS,
  type TaskDetail,
  type TaskPriority,
  type TaskUpdate,
} from "@workhub/shared";
import { useLocalStorage } from "@mantine/hooks";
import { useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { useTags } from "../../api/tags";
import { useOrderTasks, useUpdateTask } from "../../api/tasks";
import { useStatuses } from "../../api/taskStatuses";
import { formatDateTime, fromNow, subtasksLeft, taskLabel } from "../../lib/format";
import { useDraft } from "../../lib/useDraft";
import { EditableText } from "../EditableText";
import { Markdown } from "../Markdown";
import { AgentField } from "./AgentField";
import { AlertField } from "./AlertField";
import { ChecklistEditor } from "./ChecklistEditor";
import { ClientProjectPicker } from "./ClientProjectPicker";
import { DeleteTaskButton } from "./DeleteTaskButton";
import { DueDateField } from "./DueDateField";
import { StatusMenu } from "./StatusMenu";
import { TaskDates } from "./TaskDates";
import { TaskHistory } from "./TaskHistory";
import listClasses from "./TaskList.module.css";
import { TaskNotes } from "./TaskNotes";
import { SortableRows } from "./SortableRows";
import { TimeTracking } from "./TimeTracking";
import { useOpenTask } from "./useOpenTask";
import { ExpandAllContext } from "./expandAll";
import { DetailsSummary, FoldSection } from "./TaskPanelParts";
import { useTaskStatus } from "./useTaskStatus";

/**
 * Everything about one task, editable in place. Each change is saved as soon as you make it
 * (text fields when you leave them), so there's no Save button.
 */
export function TaskEditor({ task }: { task: TaskDetail }) {
  const updateTask = useUpdateTask();
  const save = (changes: TaskUpdate) => updateTask.mutate({ id: task.id, ...changes });
  const { setStatus, dialog } = useTaskStatus(task);
  const { openTask, openNewTask } = useOpenTask();
  const tags = useTags();
  const statuses = useStatuses();
  const closed = isClosedCategory(task.statusCategory);
  const cancelled = task.statusCategory === "cancelled";
  const queryClient = useQueryClient();
  const orderTasks = useOrderTasks();
  // Which parts of the panel are open, remembered in this browser for every task: the details
  // start folded under their summary line, the history too.
  const [folds, setFolds] = useLocalStorage<Folds>({
    key: "workhub.taskPanel.folds",
    defaultValue: DEFAULT_FOLDS,
  });
  const toggle = (part: keyof Folds) =>
    setFolds((current) => ({ ...DEFAULT_FOLDS, ...current, [part]: !current[part] }));
  const [expandAll, setExpandAll] = useState(false);

  // Subtasks dragged to another place: shown in the new order at once, and saved.
  function moveSubtasks(_: unknown, ids: number[]) {
    const queryKey = ["task", task.id];
    queryClient.setQueryData<TaskDetail>(queryKey, (detail) => {
      if (!detail) return detail;
      const byId = new Map(detail.subtasks.map((subtask) => [subtask.id, subtask]));
      return { ...detail, subtasks: ids.map((id) => byId.get(id)!) };
    });
    orderTasks.mutate(ids, { onError: () => void queryClient.invalidateQueries({ queryKey }) });
  }

  return (
    <Stack gap="lg">
      <Stack gap={6}>
        {task.parent && (
          <Text size="xs" c="dimmed">
            Subtask of{" "}
            <Anchor size="xs" component="button" onClick={() => openTask(task.parent!.id)}>
              {taskLabel(task.parent.id, task.parent.title)}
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
          <StatusMenu status={task.status} onChange={setStatus} />
          {task.isStuck && (
            <Badge color="red" variant="light" leftSection={<IconAlertTriangle size={12} />}>
              Stuck since {formatDateTime(task.statusChangedAt)}
            </Badge>
          )}
        </Group>
        <TaskDates task={task} onChange={save} />
      </Stack>

      <Stack gap="sm">
        <DetailsSummary task={task} open={folds.details} onToggle={() => toggle("details")} />
        {folds.details && (
          <Stack gap="md">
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
              <DueDateField dueDate={task.dueDate} onChange={(dueDate) => save({ dueDate })} />
            </Group>

            <AlertField
              remindAt={task.remindAt}
              closed={closed}
              onChange={(remindAt) => save({ remindAt })}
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

            <AgentField
              checked={task.agentAllowed}
              isSubtask={task.parentId !== null}
              onChange={(agentAllowed) => save({ agentAllowed })}
            />
          </Stack>
        )}
      </Stack>

      {task.parentId === null && (
        <FoldSection
          title={`Subtasks ${progress(subtasksLeft(task.subtaskProgress))}`}
          open={folds.subtasks}
          onToggle={() => toggle("subtasks")}
        >
          <Stack gap={6}>
            {task.subtasks.length > 0 && (
              <Paper
                withBorder
                radius="md"
                className={listClasses.rows}
                style={{ overflow: "hidden" }}
              >
                <SortableRows
                  tasks={task.subtasks}
                  rowProps={() => ({ hideClient: true, hideProject: true, hideParent: true })}
                  onMove={moveSubtasks}
                  subtasks
                />
              </Paper>
            )}
            {/* Opens the full New task panel; after "Add subtask" it comes back here. */}
            <Button
              variant="light"
              size="xs"
              w="fit-content"
              leftSection={<IconPlus size={14} />}
              onClick={() =>
                openNewTask({
                  parentId: task.id,
                  clientId: task.clientId,
                  projectId: task.projectId,
                })
              }
            >
              Add subtask
            </Button>
          </Stack>
        </FoldSection>
      )}

      <FoldSection
        title="Checklist, notes and time"
        open={folds.work}
        onToggle={() => toggle("work")}
        action={
          <Anchor component="button" size="xs" onClick={() => setExpandAll((value) => !value)}>
            {expandAll ? "Shorten" : "Expand all"}
          </Anchor>
        }
      >
        <ExpandAllContext.Provider value={expandAll}>
          <Stack gap="lg">
            <Section title={`Checklist ${progress(task.checklistProgress)}`}>
              <ChecklistEditor taskId={task.id} items={task.checklist} />
            </Section>

            <Section title="Notes">
              <TaskNotes taskId={task.id} notes={task.notes} />
            </Section>

            <Section title="Time">
              <TimeTracking task={task} />
            </Section>
          </Stack>
        </ExpandAllContext.Provider>
      </FoldSection>

      <FoldSection title="History" open={folds.history} onToggle={() => toggle("history")}>
        <TaskHistory events={task.events} />
      </FoldSection>

      <Divider />
      <Group justify="space-between">
        <Text size="xs" c="dimmed">
          {cancelled
            ? "A cancelled task can be deleted permanently, if it should never have been here."
            : "Tasks aren't deleted. Cancel a task you don't need."}
        </Text>
        {closed ? (
          <Group gap="xs">
            {cancelled && <DeleteTaskButton task={task} />}
            <Button
              variant="default"
              leftSection={<IconArrowBackUp size={16} />}
              onClick={() => save({ status: statuses.defaultKey("todo") })}
            >
              Reopen
            </Button>
          </Group>
        ) : (
          <Button
            variant="default"
            color="red"
            leftSection={<IconX size={16} />}
            onClick={() => setStatus(statuses.defaultKey("cancelled"))}
          >
            Cancel task
          </Button>
        )}
      </Group>
      {dialog}
    </Stack>
  );
}

interface Folds {
  details: boolean;
  subtasks: boolean;
  work: boolean;
  history: boolean;
}

const DEFAULT_FOLDS: Folds = { details: false, subtasks: true, work: true, history: false };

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
