import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import type { Notification, NotificationList, NotificationListQuery } from "@workhub/shared";
import { queryString } from "../lib/query-string";
import { api, ApiRequestError } from "./client";
import { showApiError } from "./mutation";
import { queryClient } from "./queryClient";

export const notificationsQuery = (query: NotificationListQuery) =>
  queryOptions({
    queryKey: ["notifications", query],
    queryFn: () => api.get<NotificationList>(`/notifications${queryString(query)}`),
  });

/**
 * Asks the API whether this tab may show a notification's pop-up. Only the first tab or browser
 * to ask gets a yes, so an alert pops up once even with the app open in two places.
 */
export async function claimPopUp(id: number): Promise<boolean> {
  try {
    await api.post<Notification>(`/notifications/${id}/pop-up`, {});
    return true;
  } catch (error) {
    if (error instanceof ApiRequestError && error.code === "already_popped_up") return false;
    throw error;
  }
}

/**
 * Marking as read only changes the bell, so only the notifications are reloaded, and a failure
 * isn't worth a pop-up of its own: the notification simply stays unread.
 */
function useNotificationMutation<T>(mutationFn: (variables: T) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["notifications"] }),
  });
}

export const useMarkRead = () =>
  useNotificationMutation(({ id, read = true }: { id: number; read?: boolean }) =>
    api.patch<Notification>(`/notifications/${id}`, { read }),
  );

export const useReadAll = () =>
  useNotificationMutation((upToId: number) =>
    api.post<{ marked: number }>("/notifications/read-all", { upToId }),
  );

/**
 * Brings back something deleted, through the restore path its notification gives, then reloads
 * everything. It isn't tied to a component, so a pop-up's Undo still works after the deleted
 * thing's row has disappeared from the page.
 */
export async function undoDelete(undoPath: string): Promise<void> {
  try {
    await api.post<unknown>(undoPath.replace(/^\/api/, ""), {});
  } catch (error) {
    showApiError(error);
  }
  await queryClient.invalidateQueries();
}

export const useUndo = () => useMutation({ mutationFn: undoDelete });

/**
 * Deletes something deleted for good, through the path its notification gives (purgePath: a
 * note or a note entry), then reloads everything.
 */
export async function purgeDeleted(purgePath: string): Promise<void> {
  try {
    await api.delete(purgePath.replace(/^\/api/, ""));
  } catch (error) {
    showApiError(error);
  }
  await queryClient.invalidateQueries();
}

export const usePurge = () => useMutation({ mutationFn: purgeDeleted });
