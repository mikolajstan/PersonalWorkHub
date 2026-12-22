import { useQuery } from "@tanstack/react-query";
import type { McpStatus } from "@workhub/shared";
import { api } from "./client";

/** The MCP server: whether it's on, and the address other apps connect to. */
export function useMcpStatus() {
  return useQuery({
    queryKey: ["mcp"],
    queryFn: () => api.get<McpStatus>("/mcp"),
    refetchInterval: 30_000,
  });
}
