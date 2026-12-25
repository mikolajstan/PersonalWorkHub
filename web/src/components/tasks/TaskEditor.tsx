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
  TextInput,
  Tooltip,
} from "@mantine/core";
import {
  IconAlertTriangle,
  IconArrowLeft,
  IconArrowBackUp,
  IconExternalLink,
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
import type { ReactNode } from "react";
import { Link } from "react-router";
import { useTags } from "../../api/tags";
import { useOrderTasks, useUpdateTask } from "../../api/tasks";
import { useStatuses } from "../../api/taskStatuses";
import { formatDateTime, subtasksLeft, taskLabel } from "../../lib/format";
import { useDraft } from "../../lib/useDraft";
import { requestTerminal } from "../../terminal/terminalRequest";
import { EditableText } from "../EditableText";
import { AgentField } from "./AgentField";
import { SendToAgentButton } from "./SendToAgent";
import { AlertField } from "./AlertField";
import { ChecklistEditor } from "./ChecklistEditor";
import { ClientProjectPicker } from "./ClientProjectPicker";
import { DeleteTaskButton } from "./DeleteTaskButton";
import { DueDateField } from "./DueDateField";
import { ExpandAllButton } from "./ExpandAllButton";
import { TaskActions } from "./TaskActions";
import { StatusMenu } from "./StatusMenu";
import { TaskDates } from "./TaskDates";
import { TaskHistory } from "./TaskHistory";
import listClasses from "./TaskList.module.css";
import { TaskNotes } from "./TaskNotes";
import { SortableRows } from "./SortableRows";
import { SortableSections } from "./SortableSections";
import { TimerButton } from "./TimerButton";
import { hasTimerButton, TimeTotals, TimeTracking } from "./TimeTracking";
import { OPEN_TIME_ENTRIES, useOpenEntries } from "./useOpenEntries";
import { useOpenTask } from "./useOpenTask";
import { useSectionOrder, type SectionId } from "./useSectionOrder";
import { ExpandablesContext, useExpandables } from "./expandAll";
import { DetailsSummary, FoldSection, QuickLinks } from "./TaskPanelParts";
import { useTaskStatus } from "./useTaskStatus";
import { AddButton } from "../Buttons";

/**
 * Everything about one task, editable in place. Each change is saved as soon as you make it
 * (text fields when you leave them), so there's no Save button.
 */
export function TaskEditor({ task }: { task: TaskDetail }) {
  const updateTask = useUpdateTask();
  const save = (changes: TaskUpdate) => updateTask.mutate({ id: task.id, ...changes });
  const { setStatus, dialog } = useTaskStatus(task);
  const { openNewTask } = useOpenTask();
  const tags = useTags();
  const statuses = useStatuses();
  const closed = isClosedCategory(task.statusCategory);
  const cancelled = task.statusCategory === "cancelled";
  const queryClient = useQueryClient();
  const orderTasks = useOrderTasks();
  const sectionOrder = useSectionOrder(task.id);
  // Which parts of the panel are open, remembered in this browser for every task: the details
  // start folded under their summary line, the history too.
  const [storedFolds, setFolds] = useLocalStorage<Partial<Folds>>({
    key: "workhub.taskPanel.folds",
    defaultValue: DEFAULT_FOLDS,
  });
  // Sections added later start as their default says.
  const folds: Folds = { ...DEFAULT_FOLDS, ...storedFolds };
  const toggle = (part: keyof Folds) =>
    setFolds((current) => {
      const now = { ...DEFAULT_FOLDS, ...current };
      return { ...now, [part]: !now[part] };
    });
  // Notes and time entries start shortened, and which are open is remembered entry by entry. A
  // section's Expand all opens those with more to show, and is there for two or more of them.
  const entryCount = task.notes.reduce((sum, note) => sum + note.entries.length, 0);
  const openEntries = useOpenEntries();
  const longEntries = useExpandables();
  const openTimes = useOpenEntries(OPEN_TIME_ENTRIES);
  const longTimes = useExpandables();
  const expandAll = (long: typeof longEntries, open: typeof openEntries, label: string) => {
    const ids = [...long.ids];
    return (
      ids.length > 1 && (
        <ExpandAllButton
          expanded={open.allOpen(ids)}
          onChange={(expanded) => open.setOpen(ids, expanded)}
          label={label}
        />
      )
    );
  };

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

  // The sections under Details, each dragged by its title into an order this task keeps.
  const contents: Record<SectionId, ReactNode> = {
    subtasks: task.parentId === null && (
      <FoldSection
        section="subtasks"
        title={`Subtasks ${progress(subtasksLeft(task.subtaskProgress))}`}
        open={folds.subtasks}
        onToggle={() => toggle("subtasks")}
      >
        <Stack gap="sm">
          {task.subtasks.length > 0 && (
            <Paper
              withBorder
              radius="md"
              className={listClasses.rows}
              style={{ overflow: "hidden" }}
            >
              <SortableRows
                tasks={task.subtasks}
                rowProps={() => ({
                  hideClient: true,
                  hideProject: true,
                  hideParent: true,
                  openedFrom: task.id,
                })}
                onMove={moveSubtasks}
                subtasks
              />
            </Paper>
          )}
          {/* Opens the full New task panel; after "Add subtask" it comes back here. */}
          <AddButton
            onClick={() =>
              openNewTask({
                parentId: task.id,
                clientId: task.clientId,
                projectId: task.projectId,
              })
            }
          >
            Add subtask
          </AddButton>
        </Stack>
      </FoldSection>
    ),
    checklist: (
      <FoldSection
        section="checklist"
        title={`Checklist ${progress(task.checklistProgress)}`}
        open={folds.checklist}
        onToggle={() => toggle("checklist")}
      >
        <ChecklistEditor taskId={task.id} items={task.checklist} />
      </FoldSection>
    ),
    notes: (
      <FoldSection
        section="notes"
        title={`Notes ${entryCount > 0 ? `(${entryCount})` : ""}`}
        open={folds.notes}
        onToggle={() => toggle("notes")}
        action={expandAll(longEntries, openEntries, "all notes")}
      >
        <ExpandablesContext.Provider value={longEntries}>
          <TaskNotes taskId={task.id} notes={task.notes} />
        </ExpandablesContext.Provider>
      </FoldSection>
    ),
    time: (
      <FoldSection
        section="time"
        title="Time"
        open={folds.time}
        onToggle={() => toggle("time")}
        action={expandAll(longTimes, openTimes, "all time entries")}
        summary={<TimeTotals task={task} />}
        folded={hasTimerButton(task) && <TimerButton task={task} large />}
        foldedFlush
      >
        <ExpandablesContext.Provider value={longTimes}>
          <TimeTracking task={task} />
        </ExpandablesContext.Provider>
      </FoldSection>
    ),
    history: (
      <FoldSection
        section="history"
        title="History"
        open={folds.history}
        onToggle={() => toggle("history")}
      >
        <TaskHistory events={task.events} />
      </FoldSection>
    ),
  };

  return (
    <Stack gap="lg">
      <QuickLinks task={task} />
      <FoldSection
        section="details"
        title="Details"
        open={folds.details}
        onToggle={() => toggle("details")}
        folded={<DetailsSummary task={task} onOpen={() => toggle("details")} />}
        action={
          task.clientId && (
            <Anchor component={Link} to={`/clients/${task.clientId}`} size="xs">
              Open {task.clientName}
            </Anchor>
          )
        }
      >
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
      </FoldSection>

      <SortableSections
        sections={sectionOrder.order
          .filter((id) => contents[id])
          .map((id) => ({ id, content: contents[id] }))}
        onReorder={sectionOrder.setOrder}
      />

      <Divider />
      {/* When it was created, started and ended, and how long it's been in its status: looked at
          less often than the rest, so at the bottom. */}
      <TaskDates task={task} onChange={save} />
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
              size="xs"
              variant="default"
              leftSection={<IconArrowBackUp size={14} />}
              onClick={() => save({ status: statuses.defaultKey("todo") })}
            >
              Reopen
            </Button>
          </Group>
        ) : (
          <Button
            size="xs"
            variant="default"
            color="red"
            leftSection={<IconX size={14} />}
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

/**
 * The top of the task panel, in its header, so it stays in view while the rest scrolls: the
 * task's number (and its parent, for a subtask), its title, edited in place, and its status.
 */
export function TaskHeader({ task }: { task: TaskDetail }) {
  const updateTask = useUpdateTask();
  const { setStatus, dialog } = useTaskStatus(task);
  const { openTask, closeTask, backTo } = useOpenTask();
  // Opened from its parent's panel: going to the parent is a step back, like closing this one.
  const backToParent = task.parent !== null && backTo === task.parent.id;
  const toParent = () => (backToParent ? closeTask() : openTask(task.parent!.id));

  return (
    <Stack gap={4}>
      <Group gap={4} wrap="nowrap">
        {backToParent && (
          <Tooltip label={`Back to #${task.parent!.id}`}>
            <ActionIcon
              variant="subtle"
              color="gray"
              size="sm"
              onClick={toParent}
              aria-label={`Back to the parent task, #${task.parent!.id}`}
            >
              <IconArrowLeft size={16} />
            </ActionIcon>
          </Tooltip>
        )}
        <Text size="xs" c="dimmed">
          Task #{task.id}
          {task.parent && (
            <>
              {" · subtask of "}
              <Anchor size="xs" component="button" onClick={toParent}>
                {taskLabel(task.parent.id, task.parent.title)}
              </Anchor>
            </>
          )}
        </Text>
      </Group>
      {/* The title and buttons reach the panel's right edge, under the close button: its 28px
          and the 12px beside it. */}
      <Stack gap={4} mr={-40}>
        <EditableText
          value={task.title}
          onSave={(title) => updateTask.mutateAsync({ id: task.id, title })}
          fontSize="var(--mantine-font-size-xl)"
          aria-label="Task title"
          // Room for the close button above, and for the buttons below.
          styles={{ wrapper: { marginTop: 10, marginBottom: 15 } }}
        />
        <Group gap="xs">
          <StatusMenu status={task.status} onChange={setStatus} large />
          {task.isStuck && (
            <Badge color="red" variant="light" leftSection={<IconAlertTriangle size={12} />}>
              Stuck since {formatDateTime(task.statusChangedAt)}
            </Badge>
          )}
          <SendToAgentButton task={task} large />
          {task.agentChat && (
            <Anchor
              component="button"
              size="xs"
              onClick={() =>
                requestTerminal({ resume: task.agentChat!.chatId, folder: task.agentChat!.folder })
              }
            >
              Open the agent's chat
            </Anchor>
          )}
          <TaskActions task={task} />
        </Group>
      </Stack>
      {dialog}
    </Stack>
  );
}

interface Folds {
  details: boolean;
  subtasks: boolean;
  checklist: boolean;
  notes: boolean;
  time: boolean;
  history: boolean;
}

const DEFAULT_FOLDS: Folds = {
  details: false,
  subtasks: true,
  checklist: true,
  notes: true,
  time: true,
  history: false,
};

const progress = ({ done, total }: { done: number; total: number }) =>
  total > 0 ? `(${done}/${total})` : "";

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
