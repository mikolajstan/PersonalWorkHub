import { useQuery } from "@tanstack/react-query";
import type { TerminalChatList, TerminalStatus } from "@workhub/shared";
import { api } from "./client";

/** The terminal module: whether it's on, whether it can run here, and how many are running. */
export function useTerminalStatus() {
  return useQuery({
    queryKey: ["terminal"],
    queryFn: () => api.get<TerminalStatus>("/terminal"),
    refetchInterval: 30_000,
  });
}

/**
 * The latest claude chats in a folder (the terminal's usual one when none is given), while the
 * terminal window is open.
 */
export function useTerminalChats(enabled: boolean, folder?: string) {
  const query = folder ? `?folder=${encodeURIComponent(folder)}` : "";
  return useQuery({
    queryKey: ["terminal", "chats", folder ?? ""],
    queryFn: () => api.get<TerminalChatList>(`/terminal/chats${query}`),
    enabled,
    refetchInterval: enabled ? 10_000 : false,
  });
}
