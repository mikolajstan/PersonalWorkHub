import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { MyDay } from "@workhub/shared";
import { api } from "./client";
import { useApiMutation } from "./mutation";

/** The tasks planned for today, in their own order. */
export function useMyDay() {
  return useQuery({
    queryKey: ["my-day"],
    queryFn: () => api.get<MyDay>("/my-day"),
    // While it reloads after a change, keep the page as it is instead of flashing empty.
    placeholderData: keepPreviousData,
  });
}

/** The order set by dragging on My day: these tasks in this order among themselves. */
export const useOrderMyDay = () =>
  useApiMutation((ids: number[]) => api.post<void>("/my-day/order", { ids }));
