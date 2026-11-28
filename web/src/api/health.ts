import { useQuery } from "@tanstack/react-query";
import type { Health } from "@workhub/shared";
import { api } from "./client";

/** Asks the API whether it's up, and asks again every 30 seconds. */
export function useHealth() {
  return useQuery({
    queryKey: ["health"],
    queryFn: () => api.get<Health>("/health"),
    refetchInterval: 30_000,
  });
}
