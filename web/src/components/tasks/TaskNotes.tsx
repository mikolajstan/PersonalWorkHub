import {
  ActionIcon,
  Button,
  Divider,
  Group,
  Paper,
  Stack,
  Text,
  Textarea,
  TextInput,
  Tooltip,
} from "@mantine/core";
import { IconPencil, IconPlus, IconTrash } from "@tabler/icons-react";
import {
  entryLabel,
  STARTING_PROMPT_LABELS,
  type TaskNote,
  type TaskNoteEntry,
} from "@workhub/shared";
import { useState, type KeyboardEvent, type ReactNode } from "react";
import {
  useAddNoteEntry,
  useCreateNote,
  useSetNoteDeleted,
  useSetNoteEntryDeleted,
  useUpdateNote,
  useUpdateNoteEntry,
} from "../../api/tasks";
import { undoDelete } from "../../api/notifications";
import { formatDateTime, fromNow } from "../../lib/format";
import { EditableText } from "../EditableText";
import { droppedPosition, SortableList } from "../SortableList";
import { ExpandAllButton } from "./ExpandAllButton";
import { Shortened } from "./expandAll";
import { Markdown } from "../Markdown";
import { notifyDeleted } from "../notifyDeleted";
import { KEEP_PANEL_ON_ESCAPE } from "./keepPanel";
import classes from "./TaskNotes.module.css";
import { useOpenEntries } from "./useOpenEntries";

const MARKDOWN_HINT = "Markdown works: **bold**, lists, links… Ctrl+Enter or ⌘+Enter saves.";

// "Send to agent" takes its prompt from a note with one of these labels, so the field says so.
const LABEL_HINT = `Call it ${STARTING_PROMPT_LABELS.map((label) => `"${label}"`).join(" or ")} and "Send to agent" carries its latest entry over as the prompt.`;

const FIELD_CLASSES = {
  label: classes.label,
  description: classes.description,
  error: classes.description,
};

/** Ctrl+Enter or ⌘+Enter saves; Escape cancels (and doesn't close the task panel). */
function editKeys(save: () => void, cancel: () => void) {
  return (event: KeyboardEvent) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      save();
    }
    if (event.key === "Escape") cancel();
  };
}

/**
 * A task's notes. Each note has a label ("Findings", "What the client said") and its own entries,
 * oldest first, each with the date it was written, with the box for the next one under them. "Add a note" asks for the label and the first
 * entry together, like "Add a detail" in a passport.
 */
export function TaskNotes({ taskId, notes }: { taskId: number; notes: TaskNote[] }) {
  const [adding, setAdding] = useState(false);
  const updateNote = useUpdateNote();

  return (
    <Stack gap="sm">
      <SortableList
        items={notes}
        gap="var(--mantine-spacing-sm)"
        onReorder={(next, note) =>
          updateNote.mutate({ id: note.id, position: droppedPosition(next, note) })
        }
        gripLabel={(note) => `Drag the note "${note.label}" to reorder it`}
      >
        {(note) => <NoteCard note={note} />}
      </SortableList>
      {adding ? (
        <NewNoteForm taskId={taskId} onDone={() => setAdding(false)} />
      ) : (
        <Button
          variant="light"
          size="xs"
          w="fit-content"
          leftSection={<IconPlus size={14} />}
          onClick={() => setAdding(true)}
        >
          Add a note
        </Button>
      )}
    </Stack>
  );
}

function NewNoteForm({ taskId, onDone }: { taskId: number; onDone: () => void }) {
  const createNote = useCreateNote();
  const [label, setLabel] = useState("");
  const [body, setBody] = useState("");
  const ready = label.trim() !== "" && body.trim() !== "";

  function save() {
    if (!ready) return;
    createNote.mutate(
      { taskId, label: label.trim(), body: body.trim() },
      { onSuccess: () => onDone() },
    );
  }

  return (
    <Paper withBorder p="sm">
      <Stack gap="md">
        <NoteFields
          label={label}
          body={body}
          onChange={(changes) => {
            if (changes.label !== undefined) setLabel(changes.label);
            if (changes.body !== undefined) setBody(changes.body);
          }}
          onKeyDown={editKeys(save, onDone)}
          autoFocus
          required
        />
        <Group justify="flex-end" gap="xs">
          <Button variant="default" size="xs" onClick={onDone}>
            Cancel
          </Button>
          <Button size="xs" onClick={save} disabled={!ready} loading={createNote.isPending}>
            Add note
          </Button>
        </Group>
      </Stack>
    </Paper>
  );
}

/**
 * A new note's label and first entry. The task panel's "Add a note" and the New task panel's
 * notes use the same fields, so both look the same (#77).
 */
export function NoteFields({
  label,
  body,
  onChange,
  onKeyDown,
  labelPlaceholder = "Findings, Access, What the client said…",
  bodyPlaceholder,
  hint = MARKDOWN_HINT,
  autoFocus,
  required,
  rightSection,
}: {
  label: string;
  body: string;
  onChange: (changes: { label?: string; body?: string }) => void;
  onKeyDown?: (event: KeyboardEvent) => void;
  labelPlaceholder?: string;
  bodyPlaceholder?: string;
  hint?: string;
  autoFocus?: boolean;
  required?: boolean;
  /** Beside the label field, e.g. a button that removes the note. */
  rightSection?: ReactNode;
}) {
  return (
    <>
      <Group gap="xs" wrap="nowrap" align="flex-end">
        <TextInput
          label="Label"
          description={LABEL_HINT}
          classNames={FIELD_CLASSES}
          placeholder={labelPlaceholder}
          value={label}
          onChange={(event) => onChange({ label: event.currentTarget.value })}
          onKeyDown={onKeyDown}
          autoFocus={autoFocus}
          required={required}
          style={{ flex: 1 }}
          {...KEEP_PANEL_ON_ESCAPE}
        />
        {rightSection}
      </Group>
      <Textarea
        label="First entry"
        description={hint}
        classNames={FIELD_CLASSES}
        placeholder={bodyPlaceholder}
        autosize
        minRows={3}
        value={body}
        onChange={(event) => onChange({ body: event.currentTarget.value })}
        onKeyDown={onKeyDown}
        required={required}
        {...KEEP_PANEL_ON_ESCAPE}
      />
    </>
  );
}

function NoteCard({ note }: { note: TaskNote }) {
  const updateNote = useUpdateNote();
  const setDeleted = useSetNoteDeleted();
  const addEntry = useAddNoteEntry();
  const [draft, setDraft] = useState("");
  // The API lists entries newest first; here they read from the top down.
  const entries = [...note.entries].reverse();
  const openEntries = useOpenEntries();
  const entryIds = entries.map((entry) => entry.id);

  function add() {
    const body = draft.trim();
    if (!body) return;
    addEntry.mutate({ noteId: note.id, body }, { onSuccess: () => setDraft("") });
  }

  function remove() {
    // mutateAsync rather than mutate's onSuccess: the note's card is gone by the time the
    // delete is done, and a gone component's callbacks are skipped.
    void setDeleted
      .mutateAsync({ id: note.id, deleted: true })
      .then(() =>
        notifyDeleted(`Note "${note.label}"`, () =>
          undoDelete(`/api/task-notes/${note.id}/restore`),
        ),
      )
      .catch(() => {}); // useApiMutation already showed what went wrong
  }

  return (
    <Paper withBorder p="sm">
      <Stack gap="xs">
        <Group gap="xs" wrap="nowrap" align="flex-start">
          <EditableText
            value={note.label}
            onSave={(label) => updateNote.mutateAsync({ id: note.id, label })}
            style={{ flex: 1, minWidth: 0 }}
            aria-label="Note label"
            {...KEEP_PANEL_ON_ESCAPE}
          />
          {/* A single entry has its own "Show more", so this is for two or more. */}
          {entries.length > 1 && (
            <ExpandAllButton
              expanded={openEntries.allOpen(entryIds)}
              onChange={(open) => openEntries.setOpen(entryIds, open)}
              label={note.label}
            />
          )}
          <Tooltip label="Delete note">
            <ActionIcon
              variant="subtle"
              color="gray"
              onClick={remove}
              aria-label={`Delete note ${note.label}`}
            >
              <IconTrash size={16} />
            </ActionIcon>
          </Tooltip>
        </Group>

        <Stack gap="sm">
          {entries.map((entry, index) => (
            <Entry key={entry.id} entry={entry} last={index === entries.length - 1} />
          ))}
        </Stack>

        <Textarea
          size="xs"
          autosize
          minRows={1}
          placeholder="Add an entry…"
          aria-label={`New entry in ${note.label}`}
          value={draft}
          onChange={(event) => setDraft(event.currentTarget.value)}
          onKeyDown={editKeys(add, () => setDraft(""))}
          {...KEEP_PANEL_ON_ESCAPE}
        />
        {draft.trim() && (
          <Group justify="space-between" gap="xs">
            <Text size="xs" c="dimmed">
              {MARKDOWN_HINT}
            </Text>
            <Button size="compact-xs" onClick={add} loading={addEntry.isPending}>
              Add entry
            </Button>
          </Group>
        )}
      </Stack>
    </Paper>
  );
}

/** One dated entry of a note; a thin line parts it from the next one (`last` has none). */
function Entry({ entry, last }: { entry: TaskNoteEntry; last: boolean }) {
  const updateEntry = useUpdateNoteEntry();
  const setDeleted = useSetNoteEntryDeleted();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(entry.body);
  const edited = entry.updatedAt > entry.createdAt;
  const openEntries = useOpenEntries();

  function startEditing() {
    setDraft(entry.body);
    setEditing(true);
  }

  function save() {
    const body = draft.trim();
    if (!body) return;
    if (body === entry.body) return setEditing(false);
    updateEntry.mutate({ id: entry.id, body }, { onSuccess: () => setEditing(false) });
  }

  function remove() {
    void setDeleted
      .mutateAsync({ id: entry.id, deleted: true })
      .then(() =>
        notifyDeleted(entryLabel(entry.body), () =>
          undoDelete(`/api/task-note-entries/${entry.id}/restore`),
        ),
      )
      .catch(() => {}); // useApiMutation already showed what went wrong
  }

  return (
    <Stack gap={2}>
      <Group gap={4} justify="space-between" wrap="nowrap">
        <Text size="xs" c="dimmed" title={fromNow(entry.createdAt)}>
          {formatDateTime(entry.createdAt)}
          {edited && (
            <Text span size="xs" c="dimmed" title={`Edited ${formatDateTime(entry.updatedAt)}`}>
              {" "}
              · edited
            </Text>
          )}
        </Text>
        {!editing && (
          <Group gap={0} wrap="nowrap">
            <ActionIcon
              size="sm"
              variant="subtle"
              color="gray"
              onClick={startEditing}
              aria-label="Edit entry"
            >
              <IconPencil size={14} />
            </ActionIcon>
            <ActionIcon
              size="sm"
              variant="subtle"
              color="gray"
              onClick={remove}
              aria-label="Delete entry"
            >
              <IconTrash size={14} />
            </ActionIcon>
          </Group>
        )}
      </Group>
      {editing ? (
        <Stack gap={4}>
          <Textarea
            autosize
            minRows={2}
            autoFocus
            aria-label="Entry"
            value={draft}
            onChange={(event) => setDraft(event.currentTarget.value)}
            onKeyDown={editKeys(save, () => setEditing(false))}
            {...KEEP_PANEL_ON_ESCAPE}
          />
          <Group justify="flex-end" gap="xs">
            <Button variant="default" size="compact-xs" onClick={() => setEditing(false)}>
              Cancel
            </Button>
            <Button
              size="compact-xs"
              onClick={save}
              disabled={!draft.trim()}
              loading={updateEntry.isPending}
            >
              Save
            </Button>
          </Group>
        </Stack>
      ) : (
        <Shortened
          divider={!last}
          open={openEntries.isOpen(entry.id)}
          onOpenChange={(open) => openEntries.setOpen([entry.id], open)}
        >
          <Markdown>{entry.body}</Markdown>
        </Shortened>
      )}
      {editing && !last && <Divider mt={6} />}
    </Stack>
  );
}
