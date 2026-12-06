import { useQuery } from "@tanstack/react-query";
import type { Group, GroupCreate, GroupList, GroupUpdate } from "@workhub/shared";
import { queryString } from "../lib/query-string";
import { api, LIST_STALE_TIME } from "./client";
import { useApiMutation } from "./mutation";

export function useGroups(options: { includeDeleted?: boolean } = {}) {
  return useQuery({
    queryKey: ["groups", options],
    queryFn: () =>
      api.get<GroupList>(`/groups${queryString({ includeDeleted: options.includeDeleted })}`),
    select: (list) => list.items,
    staleTime: LIST_STALE_TIME,
  });
}

export const useCreateGroup = () =>
  useApiMutation((body: GroupCreate) => api.post<Group>("/groups", body));

export const useUpdateGroup = () =>
  useApiMutation(({ id, ...body }: GroupUpdate & { id: number }) =>
    api.patch<Group>(`/groups/${id}`, body),
  );

export const useSetGroupDeleted = () =>
  useApiMutation(({ id, deleted }: { id: number; deleted: boolean }) =>
    deleted ? api.delete<Group>(`/groups/${id}`) : api.post<Group>(`/groups/${id}/restore`, {}),
  );

/**
 * Saves a new order: each group's position becomes its place in the list (1, 2, 3…). Only the
 * groups whose position changes are sent, and the screen reloads once at the end.
 */
export const useReorderGroups = () =>
  useApiMutation(async (groups: Group[]) => {
    for (const [index, group] of groups.entries()) {
      if (group.position !== index + 1) {
        await api.patch<Group>(`/groups/${group.id}`, { position: index + 1 });
      }
    }
  });
