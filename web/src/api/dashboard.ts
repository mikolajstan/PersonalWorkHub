import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { Dashboard } from "@workhub/shared";
import { queryString } from "../lib/query-string";
import { api } from "./client";

/**
 * This computer's time zone, e.g. "Europe/Warsaw". The server counts days and weeks in it, so
 * "today" and "this week" on the dashboard match the calendar on this computer.
 */
const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

/** The dashboard's numbers, with charts covering the last `weeks` weeks. */
export function useDashboard(weeks: number) {
  return useQuery({
    queryKey: ["dashboard", { weeks, timeZone }],
    queryFn: () => api.get<Dashboard>(`/dashboard${queryString({ weeks, timeZone })}`),
    // When the period changes, keep showing the old charts (dimmed) until the new ones arrive.
    placeholderData: keepPreviousData,
  });
}
