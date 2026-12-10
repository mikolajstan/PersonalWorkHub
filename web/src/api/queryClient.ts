import { QueryClient } from "@tanstack/react-query";

/**
 * TanStack Query fetches data from the API, caches it, and refreshes it when it may be stale.
 * There's one cache for the whole app. It lives in its own module so code outside React
 * components, like a pop-up's Undo button, can reload data after a change too.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1 },
  },
});
