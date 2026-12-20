import { useQuery } from "@tanstack/react-query";
import type {
  Color,
  StatusCategory,
  TaskStatus,
  TaskStatusCreate,
  TaskStatusDefinition,
  TaskStatusList,
  TaskStatusUpdate,
} from "@workhub/shared";
import { api, LIST_STALE_TIME } from "./client";
import { useApiMutation } from "./mutation";

/** Every status, retired ones included (history still names them), in menu order. */
export function useTaskStatusList() {
  return useQuery({
    queryKey: ["task-statuses"],
    queryFn: () => api.get<TaskStatusList>("/task-statuses?includeDeleted=true"),
    select: (list) => list.items,
    staleTime: LIST_STALE_TIME,
  });
}

/**
 * The statuses, with the lookups the app needs: the ones to offer in menus, a status's label and
 * colour, and each category's default (what the done circle, Reopen and Cancel task use).
 * Until the list has loaded, a key stands in for its label, and a category's default is the
 * built-in status with the category's own key.
 */
export function useStatuses() {
  const list = useTaskStatusList();
  const all = list.data ?? [];
  const byKey = new Map(all.map((status) => [status.key, status]));
  const get = (key: TaskStatus): TaskStatusDefinition | undefined => byKey.get(key);

  return {
    all,
    active: all.filter((status) => !status.deletedAt),
    get,
    label: (key: TaskStatus) => get(key)?.label ?? key,
    color: (key: TaskStatus): Color => get(key)?.color ?? "gray",
    category: (key: TaskStatus): StatusCategory | undefined => get(key)?.category,
    defaultKey: (category: StatusCategory): TaskStatus =>
      all.find((status) => status.category === category && status.isDefault && !status.deletedAt)
        ?.key ?? category,
  };
}

export const useCreateTaskStatus = () =>
  useApiMutation((body: TaskStatusCreate) =>
    api.post<TaskStatusDefinition>("/task-statuses", body),
  );

export const useUpdateTaskStatus = () =>
  useApiMutation(({ id, ...body }: TaskStatusUpdate & { id: number }) =>
    api.patch<TaskStatusDefinition>(`/task-statuses/${id}`, body),
  );

export const useRetireTaskStatus = () =>
  useApiMutation(({ id, moveTasksTo }: { id: number; moveTasksTo?: TaskStatus }) =>
    api.delete<TaskStatusDefinition>(
      `/task-statuses/${id}${moveTasksTo ? `?moveTasksTo=${encodeURIComponent(moveTasksTo)}` : ""}`,
    ),
  );

export const useRestoreTaskStatus = () =>
  useApiMutation((id: number) =>
    api.post<TaskStatusDefinition>(`/task-statuses/${id}/restore`, {}),
  );
