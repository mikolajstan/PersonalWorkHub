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

/** The latest claude chats in the terminal's folder, while the terminal window is open. */
export function useTerminalChats(enabled: boolean) {
  return useQuery({
    queryKey: ["terminal", "chats"],
    queryFn: () => api.get<TerminalChatList>("/terminal/chats"),
    enabled,
    refetchInterval: enabled ? 10_000 : false,
  });
}
