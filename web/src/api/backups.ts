import { useQuery } from "@tanstack/react-query";
import type { Backup, BackupList } from "@workhub/shared";
import { api } from "./client";
import { useApiMutation } from "./mutation";

export function useBackups() {
  return useQuery({ queryKey: ["backups"], queryFn: () => api.get<BackupList>("/backups") });
}

/** Saves a copy of the database now. Everything on screen reloads afterwards, the list too. */
export const useBackUpNow = () => useApiMutation(() => api.post<Backup>("/backups", {}));
