import { keepPreviousData, queryOptions, useQuery } from "@tanstack/react-query";
import type {
  ChecklistItem,
  ChecklistItemUpdate,
  TaskCreate,
  TaskDetail,
  TaskList,
  TaskListQuery,
  TaskUpdate,
} from "@workhub/shared";
import { queryString } from "../lib/query-string";
import { api } from "./client";
import { useApiMutation } from "./mutation";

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

export function useTask(id: number | null) {
  return useQuery({
    queryKey: ["task", id],
    queryFn: () => api.get<TaskDetail>(`/tasks/${id}`),
    enabled: id !== null,
  });
}

export const useCreateTask = () =>
  useApiMutation((body: TaskCreate) => api.post<TaskDetail>("/tasks", body));

export const useUpdateTask = () =>
  useApiMutation(({ id, ...body }: TaskUpdate & { id: number }) =>
    api.patch<TaskDetail>(`/tasks/${id}`, body),
  );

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
