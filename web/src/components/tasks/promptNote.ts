import { isPromptLabel, STARTING_PROMPT_LABEL, type TaskDetail } from "@workhub/shared";
import { useAddNoteEntry, useCreateNote, useUpdateNoteEntry } from "../../api/tasks";

// What an agent is asked to do on a task: the note called "Starting prompt" or "Initial prompt".
// Its first entry is the prompt; the later ones are corrections, which the agent reads as well.

/** A task's prompt note: its label, whether it's there, and its first entry. */
export function promptOf(task: TaskDetail) {
  const note = task.notes.find((each) => isPromptLabel(each.label));
  // Entries are listed newest first.
  const entry = note?.entries.at(-1);
  return {
    label: note?.label.trim() ?? STARTING_PROMPT_LABEL,
    exists: note !== undefined && entry !== undefined,
    noteId: note?.id,
    entryId: entry?.id,
    body: entry?.body ?? "",
    corrections: Math.max(0, (note?.entries.length ?? 0) - 1),
  };
}

/** Saves other words for the prompt: they change the note's first entry, or make the note. */
export function useSavePrompt() {
  const createNote = useCreateNote();
  const addEntry = useAddNoteEntry();
  const updateEntry = useUpdateNoteEntry();
  return async (task: TaskDetail, text: string) => {
    const prompt = promptOf(task);
    const body = text.trim();
    if (!body || body === prompt.body.trim()) return;
    if (prompt.entryId) await updateEntry.mutateAsync({ id: prompt.entryId, body });
    else if (prompt.noteId) await addEntry.mutateAsync({ noteId: prompt.noteId, body });
    else await createNote.mutateAsync({ taskId: task.id, label: STARTING_PROMPT_LABEL, body });
  };
}
