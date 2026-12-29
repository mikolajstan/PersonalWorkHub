import { notifications } from "@mantine/notifications";
import {
  keepPreviousData,
  queryOptions,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  STARTING_PROMPT_LABEL,
  type ChecklistItem,
  type ChecklistItemUpdate,
  type Settings,
  type TaskActivityList,
  type TaskActivityQuery,
  type TaskCreate,
  type TaskDetail,
  type TaskList,
  type TaskListQuery,
  type TaskNote,
  type TaskNoteCreate,
  type TaskNoteEntry,
  type TaskNoteUpdate,
  type TaskUpdate,
  type TimeEntry,
  type TimeEntryCreate,
  type TimeEntryUpdate,
} from "@workhub/shared";
import { queryString } from "../lib/query-string";
import { api } from "./client";
import { showApiError, useApiMutation } from "./mutation";

/** How to load a list of tasks, for useQuery. Shared by useTasks and the alert watcher. */
export const tasksQuery = (query: TaskListQuery) =>
  queryOptions({
    queryKey: ["tasks", query],
    queryFn: () => api.get<TaskList>(`/tasks${queryString(query)}`),
  });

export function useTasks(query: TaskListQuery) {
  return useQuery({
    ...tasksQuery(query),
    // While new filters load, keep showing the previous list instead of flashing empty.
    placeholderData: keepPreviousData,
  });
}

export function useTask(id: number | null, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: ["task", id],
    queryFn: () => api.get<TaskDetail>(`/tasks/${id}`),
    enabled: id !== null && options.enabled !== false,
  });
}

/** Several tasks in full, once all of them are loaded. */
export function useTaskDetails(ids: number[]) {
  return useQueries({
    queries: ids.map((id) => ({
      queryKey: ["task", id],
      queryFn: () => api.get<TaskDetail>(`/tasks/${id}`),
    })),
    combine: (results) => ({
      tasks: results.every((result) => result.data) ? results.map((result) => result.data!) : null,
      error: results.find((result) => result.error)?.error ?? null,
    }),
  });
}

/**
 * The latest changes to all tasks, newest first, 50 at a time: fetchNextPage loads the 50 before
 * the last one shown.
 */
/** One page of the change log (#67): changes to all tasks, newest first, filtered. */
export function useTaskActivity(query: TaskActivityQuery) {
  return useQuery({
    queryKey: ["task-events", query],
    queryFn: () => api.get<TaskActivityList>(`/task-events${queryString(query)}`),
    // Keep the page on screen while the next one loads, so the table doesn't jump.
    placeholderData: keepPreviousData,
  });
}

export const useCreateTask = () =>
  useApiMutation((body: TaskCreate) => api.post<TaskDetail>("/tasks", body));

/**
 * Initialize project: the task an agent plans the new project on. What you want to build is its
 * Description, and the setup instructions from Settings are what the agent is asked to do. The
 * agent creates the project itself, once you approve its proposal.
 */
export const useCreateSetupTask = () =>
  useApiMutation(
    async ({
      clientId,
      name,
      description,
    }: {
      clientId: number;
      name: string;
      description: string;
    }) => {
      // The instructions as they are now, which may be newer than what this page loaded.
      const { projectSetupPrompt } = await api.get<Settings>("/settings");
      return api.post<TaskDetail>("/tasks", {
        title: `Initialize project: ${name}`,
        clientId,
        agentAllowed: true,
        notes: [
          { label: "Description", body: description },
          { label: STARTING_PROMPT_LABEL, body: projectSetupPrompt },
        ],
      } satisfies TaskCreate);
    },
  );

export const useUpdateTask = () =>
  useApiMutation(({ id, ...body }: TaskUpdate & { id: number }) =>
    api.patch<TaskDetail>(`/tasks/${id}`, body),
  );

/**
 * Changes several tasks, one after another, and reloads the screen once. One that's refused doesn't
 * stop the others: a notification says which ones weren't changed, and why.
 */
export function useUpdateTasks() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (changes: (TaskUpdate & { id: number })[]) => {
      const refused: string[] = [];
      for (const { id, ...body } of changes) {
        try {
          await api.patch<TaskDetail>(`/tasks/${id}`, body);
        } catch (error) {
          refused.push(`#${id}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
      if (refused.length > 0) {
        notifications.show({
          color: "red",
          title: `${refused.length} of ${changes.length} not changed`,
          message: refused.join("\n"),
          style: { whiteSpace: "pre-line" },
        });
      }
    },
    onSettled: () => queryClient.invalidateQueries(),
  });
}

/** The order set by dragging: these top-level tasks in this order among themselves. */
export const useOrderTasks = () =>
  useApiMutation((ids: number[]) => api.post<void>("/tasks/order", { ids }));

export const useAddChecklistItem = () =>
  useApiMutation(({ taskId, text }: { taskId: number; text: string }) =>
    api.post<ChecklistItem>(`/tasks/${taskId}/checklist`, { text }),
  );

export const useUpdateChecklistItem = () =>
  useApiMutation(({ id, ...body }: ChecklistItemUpdate & { id: number }) =>
    api.patch<ChecklistItem>(`/checklist-items/${id}`, body),
  );

export const useDeleteChecklistItem = () =>
  useApiMutation((id: number) => api.delete(`/checklist-items/${id}`));

// ---- Notes ----

export const useCreateNote = () =>
  useApiMutation(({ taskId, ...body }: TaskNoteCreate & { taskId: number }) =>
    api.post<TaskNote>(`/tasks/${taskId}/notes`, body),
  );

export const useUpdateNote = () =>
  useApiMutation(({ id, ...body }: TaskNoteUpdate & { id: number }) =>
    api.patch<TaskNote>(`/task-notes/${id}`, body),
  );

export const useSetNoteDeleted = () =>
  useApiMutation(({ id, deleted }: { id: number; deleted: boolean }) =>
    deleted
      ? api.delete<TaskNote>(`/task-notes/${id}`)
      : api.post<TaskNote>(`/task-notes/${id}/restore`, {}),
  );

export const useAddNoteEntry = () =>
  useApiMutation(({ noteId, body }: { noteId: number; body: string }) =>
    api.post<TaskNoteEntry>(`/task-notes/${noteId}/entries`, { body }),
  );

export const useUpdateNoteEntry = () =>
  useApiMutation(({ id, body }: { id: number; body: string }) =>
    api.patch<TaskNoteEntry>(`/task-note-entries/${id}`, { body }),
  );

export const useSetNoteEntryDeleted = () =>
  useApiMutation(({ id, deleted }: { id: number; deleted: boolean }) =>
    deleted
      ? api.delete<TaskNoteEntry>(`/task-note-entries/${id}`)
      : api.post<TaskNoteEntry>(`/task-note-entries/${id}/restore`, {}),
  );

// ---- Time tracking ----

export const useStartTimer = () =>
  useApiMutation((taskId: number) => api.post<TimeEntry>(`/tasks/${taskId}/timer`, {}));

/** Stops a task's timer. A note left out keeps the one given at the start. */
export const useStopTimer = () =>
  useApiMutation(({ taskId, note }: { taskId: number; note?: string }) =>
    api.post<TimeEntry>(`/tasks/${taskId}/timer/stop`, note === undefined ? {} : { note }),
  );

export const useAddTimeEntry = () =>
  useApiMutation(({ taskId, ...body }: TimeEntryCreate & { taskId: number }) =>
    api.post<TimeEntry>(`/tasks/${taskId}/time-entries`, body),
  );

export const useUpdateTimeEntry = () =>
  useApiMutation(({ id, ...body }: TimeEntryUpdate & { id: number }) =>
    api.patch<TimeEntry>(`/time-entries/${id}`, body),
  );

export const useDeleteTimeEntry = () =>
  useApiMutation((id: number) => api.delete<TimeEntry>(`/time-entries/${id}`));

/**
 * Deletes a cancelled task for good. Nothing is reloaded here: the task's panel has to close
 * first, or it would ask for the task again and find it gone. The caller reloads afterwards.
 */
export const useDeleteTaskPermanently = () =>
  useMutation({
    mutationFn: (id: number) => api.delete(`/tasks/${id}/permanently`),
    onError: showApiError,
  });
