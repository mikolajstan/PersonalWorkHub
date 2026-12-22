import {
  ActionIcon,
  Affix,
  Button,
  Checkbox,
  Group,
  Paper,
  Select,
  Stack,
  TagsInput,
  Text,
  TextInput,
  Title,
  Tooltip,
} from "@mantine/core";
import { IconPlus, IconSquare, IconSun, IconX } from "@tabler/icons-react";
import {
  TASK_PRIORITIES,
  TASK_PRIORITY_LABELS,
  isClosedCategory,
  type TaskCreate,
  type TaskPriority,
  type TaskStatus,
} from "@workhub/shared";
import { useState, type FormEvent, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { useProjects } from "../../api/clients";
import { useTags } from "../../api/tags";
import { useCreateTask, useTask } from "../../api/tasks";
import { taskLabel } from "../../lib/format";
import { useStatuses } from "../../api/taskStatuses";
import { useBindings } from "../../shortcuts/bindings";
import { comboParts } from "../../shortcuts/keys";
import { useShortcut } from "../../shortcuts/registry";
import { AgentField } from "./AgentField";
import { AddStepButton } from "./AddStepButton";
import { AlertField } from "./AlertField";
import { ClientProjectPicker } from "./ClientProjectPicker";
import { DueDateField } from "./DueDateField";
import { NoteFields } from "./TaskNotes";
import { getNewTaskDefaults, useOpenTask, type NewTaskDefaults } from "./useOpenTask";

/**
 * "New task": a button that opens the task panel for a new task. On a phone it's a round +
 * floating at the bottom right instead, where a thumb reaches it.
 */
export function NewTaskButton({
  defaults,
  size = "sm",
}: {
  /** What the new task starts with, e.g. the client whose page you're on. */
  defaults?: NewTaskDefaults;
  size?: "xs" | "sm";
}) {
  const { openNewTask, openTaskId, isNewTask } = useOpenTask();
  const open = () => openNewTask(defaults);
  // The shortcut does what the button does, unless the form is open already.
  useShortcut("newTask", () => (isNewTask ? false : open()));
  const { newTask } = useBindings();

  return (
    <>
      <Tooltip label={newTask && comboParts(newTask).join("+")} disabled={!newTask} openDelay={400}>
        <Button size={size} leftSection={<IconPlus size={16} />} onClick={open} visibleFrom="sm">
          New task
        </Button>
      </Tooltip>
      {/* Hidden while the panel is open: it would sit on top of the panel's own buttons. */}
      {openTaskId === null && !isNewTask && (
        <Affix position={{ bottom: 20, right: 20 }} hiddenFrom="sm">
          <ActionIcon
            size={56}
            radius="xl"
            onClick={open}
            aria-label="New task"
            style={{ boxShadow: "var(--mantine-shadow-md)" }}
          >
            <IconPlus size={26} />
          </ActionIcon>
        </Affix>
      )}
    </>
  );
}

/** Everything the New task panel can fill in before the task exists. */
interface Draft {
  title: string;
  /** Null until picked: the default To do status. */
  status: TaskStatus | null;
  priority: TaskPriority;
  clientId: number | null;
  projectId: number | null;
  dueDate: string | null;
  remindAt: string | null;
  tags: string[];
  externalUrl: string;
  agentAllowed: boolean;
  /** Also put the task on My day. */
  myDay: boolean;
  checklist: string[];
  notes: DraftNote[];
}

/** A note for a task that doesn't exist yet: its label and first entry. */
interface DraftNote {
  label: string;
  body: string;
}

/** What a new task's notes start with: most tasks begin with a description of the work. */
const FIRST_NOTE: DraftNote = { label: "Description", body: "" };

/**
 * The New task panel: the same fields as a task's panel, but nothing is saved until "Add task".
 * The panel then turns into the new task's own panel, for subtasks and more notes.
 *
 * Opened from a task's Subtasks section, it adds a subtask: it starts with the parent's client
 * and project, and after "Add subtask" it goes back to the parent's panel, which lists it.
 */
export function NewTaskForm() {
  // Read once: the defaults belong to the moment the panel was opened.
  const [defaults] = useState(getNewTaskDefaults);
  const parentId = defaults.parentId ?? null;
  const parent = useTask(parentId);
  const navigate = useNavigate();
  const [draft, setDraft] = useState<Draft>(() => {
    return {
      title: defaults.title ?? "",
      status: null,
      priority: "none",
      clientId: defaults.clientId ?? null,
      projectId: defaults.projectId ?? null,
      dueDate: null,
      remindAt: null,
      tags: [],
      externalUrl: "",
      // On unless switched off: it was easy to forget, and most tasks can go to an agent.
      agentAllowed: true,
      myDay: defaults.myDay ?? false,
      checklist: [],
      notes: [FIRST_NOTE],
    };
  });
  const change = (changes: Partial<Draft>) => setDraft((current) => ({ ...current, ...changes }));
  const createTask = useCreateTask();
  const { openTask } = useOpenTask();
  const projects = useProjects();
  const tags = useTags();
  const statuses = useStatuses();
  const status = draft.status ?? statuses.defaultKey("todo");
  const statusCategory = statuses.category(status);
  // A done or cancelled task can't be planned.
  const statusClosed = statusCategory !== undefined && isClosedCategory(statusCategory);

  // A project belongs to one client: when only the project is known (on a project's page, or
  // after picking a project first), its client is shown too, as the API will fill it in.
  const project = projects.data?.find((p) => p.id === draft.projectId);
  const clientId = draft.clientId ?? project?.clientId ?? null;

  function submit(event: FormEvent) {
    event.preventDefault();
    const title = draft.title.trim();
    if (!title || createTask.isPending) return;
    // A subtask left with its parent's client and project lets the API copy them, which also
    // works when that client or project has been deleted since.
    const keepsParentAssignment =
      parentId !== null &&
      clientId === (defaults.clientId ?? null) &&
      draft.projectId === (defaults.projectId ?? null);
    const body: TaskCreate = {
      title,
      status,
      priority: draft.priority,
      ...(keepsParentAssignment ? {} : { clientId, projectId: draft.projectId }),
      parentId,
      dueDate: draft.dueDate,
      remindAt: draft.remindAt,
      tags: draft.tags,
      externalUrl: draft.externalUrl.trim() || null,
      agentAllowed: draft.agentAllowed,
      // Only sent when ticked, so a closed status can't be refused for a box nobody ticked.
      ...(draft.myDay && !statusClosed ? { myDay: true } : {}),
      checklist: draft.checklist,
      // Notes left empty aren't sent; one with text but no label gets a plain one.
      notes: draft.notes
        .filter((note) => note.body.trim())
        .map((note) => ({ label: note.label.trim() || "Note", body: note.body.trim() })),
    };
    createTask
      .mutateAsync(body)
      .then((task) =>
        parentId !== null
          ? // The subtask panel was opened from the parent's panel: going back returns there.
            navigate(-1)
          : // Replace the address, so Back closes the panel instead of going back to an empty form.
            openTask(task.id, { replace: true }),
      )
      // The reason is already shown as a notification; the form keeps what was filled in.
      .catch(() => {});
  }

  return (
    <form onSubmit={submit}>
      <Stack gap="lg">
        {parentId !== null && (
          <Text size="sm" c="dimmed">
            Subtask of{" "}
            <Text span fw={600} c="var(--mantine-color-text)">
              {parent.data ? taskLabel(parentId, parent.data.title) : `task #${parentId}`}
            </Text>
          </Text>
        )}
        <Stack gap="sm">
          <TextInput
            label="Title"
            placeholder="What needs doing?"
            required
            data-autofocus
            value={draft.title}
            onChange={(event) => change({ title: event.currentTarget.value })}
          />
          <Select
            label="Status"
            data={statuses.active.map((option) => ({ value: option.key, label: option.label }))}
            value={status}
            onChange={(value) => value && change({ status: value })}
            allowDeselect={false}
          />
        </Stack>

        <ClientProjectPicker
          clientId={clientId}
          clientName={null}
          projectId={draft.projectId}
          projectName={null}
          onChange={(changes) => {
            // Picking a project fills in its client, as the API would.
            const picked = projects.data?.find((p) => p.id === changes.projectId);
            change({ ...changes, ...(picked ? { clientId: picked.clientId } : {}) });
          }}
        />

        <Group grow align="flex-start">
          <Select
            label="Priority"
            data={TASK_PRIORITIES.map((p) => ({ value: p, label: TASK_PRIORITY_LABELS[p] }))}
            value={draft.priority}
            onChange={(value) => value && change({ priority: value as TaskPriority })}
            allowDeselect={false}
          />
          <DueDateField dueDate={draft.dueDate} onChange={(dueDate) => change({ dueDate })} />
        </Group>

        <AlertField
          remindAt={draft.remindAt}
          closed={statusClosed}
          onChange={(remindAt) => change({ remindAt })}
        />

        <TagsInput
          label="Tags"
          placeholder="Add a tag and press Enter"
          data={(tags.data ?? []).map((tag) => tag.name)}
          value={draft.tags}
          onChange={(names) => change({ tags: names })}
          clearable
        />

        <TextInput
          label="Link to the task in the CRM"
          placeholder="https://…"
          type="url"
          value={draft.externalUrl}
          onChange={(event) => change({ externalUrl: event.currentTarget.value })}
        />

        <AgentField
          checked={draft.agentAllowed}
          isSubtask={parentId !== null}
          onChange={(agentAllowed) => change({ agentAllowed })}
        />

        {!statusClosed && (
          <Checkbox
            label={
              <>
                <IconSun size={14} style={{ verticalAlign: -2, marginRight: 4 }} />
                Also put it on My day
              </>
            }
            description="Plan it for today, so it shows on My day."
            checked={draft.myDay}
            onChange={(event) => change({ myDay: event.currentTarget.checked })}
          />
        )}

        <Section title="Notes">
          <DraftNotes notes={draft.notes} onChange={(notes) => change({ notes })} />
        </Section>

        <Section title="Checklist">
          <DraftChecklist lines={draft.checklist} onChange={(checklist) => change({ checklist })} />
        </Section>

        <Text size="sm" c="dimmed">
          {parentId !== null
            ? "Nothing is saved until you add the subtask. Then you're back in its parent task."
            : "Nothing is saved until you add the task. Subtasks can be added right after."}
        </Text>
        <Group>
          <Button type="submit" disabled={!draft.title.trim()} loading={createTask.isPending}>
            {parentId !== null ? "Add subtask" : "Add task"}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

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

/**
 * Notes for a task that doesn't exist yet, sent with it: a "Description" to start with, and
 * more with "Add a note". Each is a label and its first entry, like "Add a note" on a task.
 */
function DraftNotes({
  notes,
  onChange,
}: {
  notes: DraftNote[];
  onChange: (notes: DraftNote[]) => void;
}) {
  const update = (index: number, changes: Partial<DraftNote>) =>
    onChange(notes.map((note, i) => (i === index ? { ...note, ...changes } : note)));

  return (
    <Stack gap="sm">
      {notes.map((note, index) => (
        <Paper key={index} withBorder p="sm">
          <Stack gap="xs">
            <NoteFields
              label={note.label}
              body={note.body}
              onChange={(changes) => update(index, changes)}
              labelPlaceholder="Description, Access, What the client said…"
              bodyPlaceholder="What needs doing, what's wrong…"
              hint={NOTE_HINT}
              rightSection={
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  size="lg"
                  onClick={() => onChange(notes.filter((_, i) => i !== index))}
                  aria-label={`Remove note ${note.label || index + 1}`}
                >
                  <IconX size={16} />
                </ActionIcon>
              }
            />
          </Stack>
        </Paper>
      ))}
      <Button
        variant="light"
        size="xs"
        w="fit-content"
        leftSection={<IconPlus size={14} />}
        onClick={() => onChange([...notes, { label: "", body: "" }])}
      >
        Add a note
      </Button>
    </Stack>
  );
}

const NOTE_HINT = "Markdown works: **bold**, lists, links… A note left empty isn't added.";

/** Checklist lines for a task that doesn't exist yet: they're sent with it. */
function DraftChecklist({
  lines,
  onChange,
}: {
  lines: string[];
  onChange: (lines: string[]) => void;
}) {
  return (
    <Stack gap={4}>
      {lines.map((line, index) => (
        <Group key={index} gap="xs" wrap="nowrap">
          <IconSquare size={16} color="var(--mantine-color-dimmed)" style={{ flexShrink: 0 }} />
          <Text size="sm" style={{ flex: 1, overflowWrap: "anywhere" }}>
            {line}
          </Text>
          <ActionIcon
            variant="subtle"
            color="gray"
            size="sm"
            onClick={() => onChange(lines.filter((_, i) => i !== index))}
            aria-label={`Remove "${line}"`}
          >
            <IconX size={14} />
          </ActionIcon>
        </Group>
      ))}
      <AddStepButton onAdd={(line) => onChange([...lines, line])} />
    </Stack>
  );
}
