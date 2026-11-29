import { useQuery } from "@tanstack/react-query";
import type { Settings, SettingsUpdate } from "@workhub/shared";
import { api } from "./client";
import { useApiMutation } from "./mutation";

export function useSettings() {
  return useQuery({ queryKey: ["settings"], queryFn: () => api.get<Settings>("/settings") });
}

export const useUpdateSettings = () =>
  useApiMutation((body: SettingsUpdate) => api.patch<Settings>("/settings", body));
