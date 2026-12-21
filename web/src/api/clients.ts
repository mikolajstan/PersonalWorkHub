import { useMutation, useQuery } from "@tanstack/react-query";
import type {
  Client,
  ClientCreate,
  ClientList,
  ClientUpdate,
  Project,
  ProjectCreate,
  ProjectList,
  ProjectUpdate,
} from "@workhub/shared";
import { queryString } from "../lib/query-string";
import { api, LIST_STALE_TIME } from "./client";
import { showApiError, useApiMutation } from "./mutation";

// ---- Clients ----

export function useClients(options: { includeDeleted?: boolean } = {}) {
  return useQuery({
    queryKey: ["clients", options],
    queryFn: () =>
      api.get<ClientList>(`/clients${queryString({ includeDeleted: options.includeDeleted })}`),
    select: (list) => list.items,
    staleTime: LIST_STALE_TIME,
  });
}

/** One client. Pass `enabled: false` while the id isn't known yet, so nothing is requested. */
export function useClient(id: number, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: ["client", id],
    queryFn: () => api.get<Client>(`/clients/${id}`),
    enabled: options.enabled ?? true,
  });
}

export const useCreateClient = () =>
  useApiMutation((body: ClientCreate) => api.post<Client>("/clients", body));

export const useUpdateClient = () =>
  useApiMutation(({ id, ...body }: ClientUpdate & { id: number }) =>
    api.patch<Client>(`/clients/${id}`, body),
  );

export const useSetClientDeleted = () =>
  useApiMutation(({ id, deleted }: { id: number; deleted: boolean }) =>
    deleted ? api.delete<Client>(`/clients/${id}`) : api.post<Client>(`/clients/${id}/restore`, {}),
  );

/**
 * Deletes a deleted client for good, with its projects and tasks (#91). It doesn't reload what's
 * on screen by itself: the client's page has to be left first, since the client is gone.
 */
export const useDeleteClientPermanently = () =>
  useMutation({
    mutationFn: (id: number) => api.delete(`/clients/${id}/permanently`),
    onError: showApiError,
  });

// ---- Projects ----

export function useProjects(options: { clientId?: number; includeDeleted?: boolean } = {}) {
  return useQuery({
    queryKey: ["projects", options],
    queryFn: () => api.get<ProjectList>(`/projects${queryString(options)}`),
    select: (list) => list.items,
    staleTime: LIST_STALE_TIME,
  });
}

export function useProject(id: number, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: ["project", id],
    queryFn: () => api.get<Project>(`/projects/${id}`),
    enabled: options.enabled ?? true,
  });
}

export const useCreateProject = () =>
  useApiMutation((body: ProjectCreate) => api.post<Project>("/projects", body));

export const useUpdateProject = () =>
  useApiMutation(({ id, ...body }: ProjectUpdate & { id: number }) =>
    api.patch<Project>(`/projects/${id}`, body),
  );

export const useSetProjectDeleted = () =>
  useApiMutation(({ id, deleted }: { id: number; deleted: boolean }) =>
    deleted
      ? api.delete<Project>(`/projects/${id}`)
      : api.post<Project>(`/projects/${id}/restore`, {}),
  );
