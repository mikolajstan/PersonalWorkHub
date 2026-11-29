// Entry point of the web app: sets up the providers every page relies on, then draws the router.
import "@mantine/core/styles.css";
import "@mantine/dates/styles.css";
import "@mantine/notifications/styles.css";

import { MantineProvider } from "@mantine/core";
import { Notifications } from "@mantine/notifications";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router";
import { router } from "./router";
import { theme } from "./theme";

// TanStack Query fetches data from the API, caches it, and refreshes it when it may be stale.
const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1 },
  },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {/* Mantine: the component library (buttons, layout, forms) and the light/dark theme. */}
    <MantineProvider theme={theme} defaultColorScheme="auto">
      {/* Where pop-up messages appear, e.g. when the API refuses a change. */}
      <Notifications position="bottom-right" />
      <QueryClientProvider client={queryClient}>
        {/* React Router: decides which page to show for the current address. */}
        <RouterProvider router={router} />
      </QueryClientProvider>
    </MantineProvider>
  </StrictMode>,
);
