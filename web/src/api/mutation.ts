import { notifications } from "@mantine/notifications";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiRequestError } from "./client";

/**
 * Like TanStack Query's useMutation, plus two things every change in this app needs:
 *  - afterwards, everything on screen is reloaded from the API, so counts, lists and the
 *    open task all stay in sync. The API runs on this computer, so that's cheap.
 *  - if the API refuses, the reason is shown as a notification.
 */
export function useApiMutation<TVariables, TResult>(
  mutationFn: (variables: TVariables) => Promise<TResult>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => queryClient.invalidateQueries(),
    onError: showApiError,
  });
}

export function showApiError(error: unknown): void {
  notifications.show({
    color: "red",
    title: "That didn't work",
    message:
      error instanceof ApiRequestError || error instanceof Error ? error.message : String(error),
  });
}
