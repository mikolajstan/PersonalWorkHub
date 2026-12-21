import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import type { Review, ReviewSummary } from "@workhub/shared";
import { queryString } from "../lib/query-string";
import { api } from "./client";

/**
 * This computer's time zone, e.g. "Europe/Warsaw". The server counts the days of a range in it, so
 * a day on the Review page is the same day as on this computer's calendar.
 */
const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

/** The review of the days from `from` to `to` (YYYY-MM-DD, both included). */
export function useReview(from: string, to: string) {
  return useQuery({
    queryKey: ["review", { from, to, timeZone }],
    queryFn: () => api.get<Review>(`/review${queryString({ from, to, timeZone })}`),
    // When the range changes, keep showing the old one (dimmed) until the new one arrives.
    placeholderData: keepPreviousData,
  });
}

/**
 * Asks an agent for a summary of a range. It reads and writes nothing in the app, so unlike the
 * other changes it doesn't reload everything afterwards, and the page shows its errors itself.
 */
export function useReviewSummary() {
  return useMutation({
    mutationFn: ({ from, to }: { from: string; to: string }) =>
      api.post<ReviewSummary>("/review/summary", { from, to, timeZone }),
  });
}
