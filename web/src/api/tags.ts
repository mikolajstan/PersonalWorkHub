import { useQuery } from "@tanstack/react-query";
import type { Tag, TagCreate, TagList, TagUpdate } from "@workhub/shared";
import { queryString } from "../lib/query-string";
import { api, LIST_STALE_TIME } from "./client";
import { useApiMutation } from "./mutation";

export function useTags(options: { includeDeleted?: boolean } = {}) {
  return useQuery({
    queryKey: ["tags", options],
    queryFn: () =>
      api.get<TagList>(`/tags${queryString({ includeDeleted: options.includeDeleted })}`),
    select: (list) => list.items,
    staleTime: LIST_STALE_TIME,
  });
}

export const useCreateTag = () => useApiMutation((body: TagCreate) => api.post<Tag>("/tags", body));

export const useUpdateTag = () =>
  useApiMutation(({ id, ...body }: TagUpdate & { id: number }) =>
    api.patch<Tag>(`/tags/${id}`, body),
  );

export const useSetTagDeleted = () =>
  useApiMutation(({ id, deleted }: { id: number; deleted: boolean }) =>
    deleted ? api.delete<Tag>(`/tags/${id}`) : api.post<Tag>(`/tags/${id}/restore`, {}),
  );
